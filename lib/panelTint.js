// SPDX-License-Identifier: GPL-3.0-or-later
//
// Orchestrates tracking, sampling and painting.
//
// Each maximized window is sampled immediately once settled, plus 2 follow-up
// resamples while it stays in the foreground to get past splash screens. The
// colour is then cached for the lifetime of the window with zero further
// sampling.
//
// When a cached window is animating into place (e.g. maximizing), painting is
// delayed by MAXIMIZE_TINT_DELAY_MS so the colour lands as it hits the bar.

import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {sameColor} from './color.js';
import {FOLLOWUP_DELAYS_MS, MAX_SAMPLES, MAXIMIZE_TINT_DELAY_MS, RETRY_MS} from './constants.js';
import {dbg, fmtColor, fmtWin} from './debug.js';
import {PanelPainter} from './painter.js';
import {StripSampler} from './sampler.js';
import {findTopWindow, unsettledReason} from './stacking.js';
import {WindowTracker} from './windowTracker.js';

export class PanelTint {
    constructor() {
        this._painter = new PanelPainter(Main.panel);
        this._sampler = new StripSampler();
        this._colorCache = new WeakMap(); // MetaWindow -> { color: [r, g, b], count: number }

        this._color = null;      // [r, g, b] currently applied, or null
        this._suspended = Main.overview.visible;

        this._sampleId = 0;
        this._tintDelayId = 0;
        this._pendingColor = null;
        this._busy = false;
        this._destroyed = false;

        dbg(`init suspended=${this._suspended}`);

        this._tracker = new WindowTracker({
            onUpdate: () => this._update(),
            onEffectsCompleted: () => {
                if (this._tintDelayId)
                    this._flushPendingColor();
                const win = this._tracker.window;
                if (win && !this._colorCache.has(win))
                    this._scheduleSample(0, 'effects-completed');
            },
        });
        Main.overview.connectObject(
            'showing', () => this._setSuspended(true),
            'hidden', () => this._setSuspended(false),
            this);

        this._tracker.queueUpdate('init');
    }

    destroy() {
        dbg('destroy');
        this._destroyed = true;

        Main.overview.disconnectObject(this);
        this._tracker.destroy();
        this._cancelPendingColor();
        this._cancelSample();
        this._sampler.destroy();

        this._color = null;
        this._painter.destroy();

        this._tracker = null;
        this._sampler = null;
        this._painter = null;
    }

    // ---- state -----------------------------------------------------------

    _update() {
        const win = findTopWindow();

        // A fullscreen window hides the panel: stop sampling, keep the tint.
        if (win?.fullscreen) {
            dbg(`update top=${fmtWin(win)} fullscreen -> pause tracking`);
            this._cancelPendingColor();
            this._tracker.track(null);
            return;
        }

        const changed = this._tracker.track(win);
        if (changed)
            this._cancelPendingColor();
        if (!this._suspended)
            this._painter.setCompact(Boolean(win));
        if (!win) {
            dbg('update top=none -> clear tint');
            this._cancelPendingColor();
            this._cancelSample();
            this._setColor(null);
            return;
        }

        const state = this._colorCache.get(win);
        if (state) {
            if (changed) {
                dbg(`update top=${fmtWin(win)} cached=${fmtColor(state.color)} samples=${state.count}/${MAX_SAMPLES}`);
                this._cancelSample();
                this._applyCachedColor(state.color);
                if (state.count < MAX_SAMPLES)
                    this._scheduleFollowup(state.count, `followup-${state.count}`);
            } else if (state.count < MAX_SAMPLES && !this._sampleId && !this._busy) {
                this._scheduleFollowup(state.count, `followup-${state.count}`);
            }
            return;
        }

        // First time seeing this maximized window: sample immediately once
        // settled. The current tint stays until then (no flash of the default
        // panel); _sample() clears it if the sample can't be taken.
        if (changed) {
            dbg(`update top=${fmtWin(win)} uncached -> immediate sample`);
            this._cancelSample();
            this._scheduleSample(0, 'initial');
        } else if (!this._sampleId && !this._busy) {
            this._scheduleSample(0, 'uncached-retry');
        }
    }

    _setSuspended(suspended) {
        dbg(`suspended=${suspended}`);
        this._suspended = suspended;
        if (suspended)
            this._cancelSample();
        this._render();
        if (!suspended)
            this._tracker.queueUpdate('overview-hidden');
    }

    // ---- sampling --------------------------------------------------------

    _scheduleFollowup(count, reason) {
        this._scheduleSample(FOLLOWUP_DELAYS_MS[count - 1], reason);
    }

    _scheduleSample(delay, reason = '') {
        const win = this._tracker.window;
        if (!win || this._suspended || this._busy)
            return;
        const state = this._colorCache.get(win);
        if (state && state.count >= MAX_SAMPLES)
            return;

        this._cancelSample();
        dbg(`scheduleSample delay=${Math.round(delay)}ms reason=${reason}`);
        this._sampleId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
            this._sampleId = 0;
            this._sample().catch(logError);
            return GLib.SOURCE_REMOVE;
        });
    }

    _cancelSample() {
        if (this._sampleId)
            GLib.source_remove(this._sampleId);
        this._sampleId = 0;
    }

    async _sample() {
        const win = this._tracker.window;
        const actor = this._tracker.actor;
        if (!win || !actor || this._suspended)
            return;

        const unsettled = unsettledReason(actor);
        if (unsettled) {
            dbg(`sample deferred (${unsettled}) -> retry in ${RETRY_MS}ms`);
            this._scheduleSample(RETRY_MS, `retry:${unsettled}`);
            return;
        }

        const area = this._sampler.area(win, actor);
        if (!area) {
            this._clearIfUncached(win);
            return;
        }

        this._busy = true;
        let color = null;
        try {
            color = await this._sampler.capture(area);
        } catch (e) {
            console.warn(`[panel-tint] capture failed: ${e.message}`);
        } finally {
            this._busy = false;
        }

        if (this._destroyed)
            return;

        const target = this._tracker.window;
        const stillTarget = win === target;
        if (color && stillTarget && !this._suspended) {
            const prev = this._colorCache.get(win);
            const count = (prev?.count ?? 0) + 1;
            this._colorCache.set(win, {color, count});
            this._cancelPendingColor();
            this._setColor(color);
            if (count < MAX_SAMPLES)
                this._scheduleFollowup(count, `followup-${count}`);
            else
                dbg(`sample locked win=${fmtWin(win)} color=${fmtColor(color)} (${count}/${MAX_SAMPLES})`);
        } else {
            dbg(`sample discarded stillTarget=${stillTarget} suspended=${this._suspended} hasColor=${Boolean(color)}`);
            if (stillTarget && !color)
                this._clearIfUncached(win);
            if (!stillTarget && target) {
                const nextState = this._colorCache.get(target);
                if (!nextState)
                    this._scheduleSample(0, 'post-capture');
                else if (nextState.count < MAX_SAMPLES)
                    this._scheduleFollowup(nextState.count, 'post-capture-followup');
            }
        }
    }

    /**
     * The tint still shows a previous window's colour while `win` waits for
     * its first sample. Drop it when that sample can't be taken.
     */
    _clearIfUncached(win) {
        if (!this._colorCache.has(win))
            this._setColor(null);
    }

    // ---- painting --------------------------------------------------------

    /**
     * Apply a cached colour right away, or after MAXIMIZE_TINT_DELAY_MS if the
     * window actor is currently animating into place.
     */
    _applyCachedColor(color) {
        this._cancelPendingColor();
        const actor = this._tracker.actor;
        const animating = Boolean(actor && (
            actor.__animationInfo ||
            actor.translation_y !== 0 ||
            actor.scale_y !== 1));
        if (!animating) {
            this._setColor(color);
            return;
        }

        dbg(`delay cached tint ${MAXIMIZE_TINT_DELAY_MS}ms win=${fmtWin(this._tracker.window)}`);
        this._pendingColor = color;
        this._tintDelayId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, MAXIMIZE_TINT_DELAY_MS, () => {
            this._tintDelayId = 0;
            this._flushPendingColor();
            return GLib.SOURCE_REMOVE;
        });
    }

    _flushPendingColor() {
        const color = this._pendingColor;
        this._cancelPendingColor();
        if (color)
            this._setColor(color);
    }

    _cancelPendingColor() {
        if (this._tintDelayId)
            GLib.source_remove(this._tintDelayId);
        this._tintDelayId = 0;
        this._pendingColor = null;
    }

    /** @returns {boolean} whether the applied colour changed */
    _setColor(color) {
        if (sameColor(color, this._color))
            return false;
        this._color = color;
        this._render();
        return true;
    }

    _render() {
        this._painter.render(this._suspended ? null : this._color);
    }
}
