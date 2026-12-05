// SPDX-License-Identifier: GPL-3.0-or-later
//
// Follows the top-most maximized window on the primary monitor, using only
// compositor signals (restack, size change, workspace switch...). Bursts of
// signals are coalesced into a single update before the next redraw.

import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {dbg, fmtWin} from './debug.js';

export class WindowTracker {
    /**
     * @param {object} callbacks
     * @param {() => void} callbacks.onUpdate called (once per frame at most)
     *   when the window stack may have changed
     * @param {() => void} callbacks.onEffectsCompleted called when the tracked
     *   window's actor finishes a map/size/minimize effect
     */
    constructor({onUpdate, onEffectsCompleted}) {
        this._onUpdate = onUpdate;
        this._onEffectsCompleted = onEffectsCompleted;
        this._laters = global.compositor.get_laters();
        this._updateId = 0;

        this._window = null;     // MetaWindow being followed
        this._actor = null;      // its MetaWindowActor

        const relevant = win =>
            win === this._window || win?.is_maximized() || win?.fullscreen;

        global.display.connectObject(
            'restacked', () => this.queueUpdate('restacked'),
            'window-entered-monitor', (_d, _mon, win) => {
                if (relevant(win))
                    this.queueUpdate('window-entered-monitor');
            },
            'in-fullscreen-changed', () => this.queueUpdate('in-fullscreen-changed'),
            this);
        global.window_manager.connectObject(
            'map', (_wm, actor) => {
                if (relevant(actor.meta_window))
                    this.queueUpdate('map');
            },
            'size-changed', (_wm, actor) => {
                if (relevant(actor.meta_window))
                    this.queueUpdate('size-changed');
            },
            'minimize', (_wm, actor) => {
                if (relevant(actor.meta_window))
                    this.queueUpdate('minimize');
            },
            'unminimize', (_wm, actor) => {
                if (relevant(actor.meta_window))
                    this.queueUpdate('unminimize');
            },
            'switch-workspace', () => this.queueUpdate('switch-workspace'),
            this);
        Main.layoutManager.connectObject(
            'monitors-changed', () => this.queueUpdate('monitors-changed'),
            this);
    }

    destroy() {
        global.display.disconnectObject(this);
        global.window_manager.disconnectObject(this);
        Main.layoutManager.disconnectObject(this);
        this.track(null);

        if (this._updateId)
            this._laters.remove(this._updateId);
        this._updateId = 0;
        this._onUpdate = null;
        this._onEffectsCompleted = null;
    }

    /** @type {?Meta.Window} */
    get window() {
        return this._window;
    }

    /** @type {?Meta.WindowActor} */
    get actor() {
        return this._actor;
    }

    queueUpdate(reason = '') {
        if (this._updateId)
            return;

        dbg(`queueUpdate reason=${reason}`);
        this._updateId = this._laters.add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._updateId = 0;
            this._onUpdate();
            return GLib.SOURCE_REMOVE;
        });
    }

    /**
     * Start following `win` (or stop following, with null).
     *
     * @param {?Meta.Window} win
     * @returns {boolean} whether the tracked window changed
     */
    track(win) {
        if (win === this._window)
            return false;

        dbg(`track ${fmtWin(this._window)} -> ${fmtWin(win)}`);
        this._actor?.disconnectObject(this);
        this._window = win;
        this._actor = win?.get_compositor_private() ?? null;
        this._actor?.connectObject(
            'effects-completed', () => this._onEffectsCompleted(),
            'destroy', () => {
                this.track(null);
                this.queueUpdate('actor-destroy');
            },
            this);
        return true;
    }
}
