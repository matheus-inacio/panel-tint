// SPDX-License-Identifier: GPL-3.0-or-later
//
// Queries over the window stack on the primary monitor: which window to
// follow, whether it is settled enough to sample, and what covers it.

import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {fmtWin} from './debug.js';

/** Top-most maximized or fullscreen normal window on the primary monitor. */
export function findTopWindow() {
    const primary = Main.layoutManager.primaryIndex;
    const workspace = global.workspace_manager.get_active_workspace();
    const windows = global.display.sort_windows_by_stacking(
        workspace.list_windows());

    for (let i = windows.length - 1; i >= 0; i--) {
        const w = windows[i];
        if (w.minimized ||
            w.get_window_type() !== Meta.WindowType.NORMAL ||
            w.get_monitor() !== primary)
            continue;
        if (w.fullscreen || w.is_maximized())
            return w;
    }
    return null;
}

/**
 * @param {Meta.WindowActor} actor
 * @returns {?string} null when settled, or a debug reason string when not.
 */
export function unsettledReason(actor) {
    if (Main.modalCount !== 0)
        return `modalCount=${Main.modalCount}`;
    if (!actor.visible)
        return 'actor-hidden';
    if (actor.__animationInfo)
        return 'resize-animation';
    if (actor.scale_x !== 1 || actor.scale_y !== 1)
        return `scale=${actor.scale_x.toFixed(2)}x${actor.scale_y.toFixed(2)}`;
    if (actor.translation_x !== 0 || actor.translation_y !== 0)
        return `translation=${Math.round(actor.translation_x)},${Math.round(actor.translation_y)}`;
    if (actor.get_transition('opacity') || actor.get_transition('scale-x') || actor.get_transition('scale-y'))
        return 'transition';

    // Also defer if any visible window stacked above the target on the
    // primary monitor is animating (e.g. unmaximizing, minimizing, closing),
    // since its animated actor or resize clone still covers the sample strip.
    const primary = Main.layoutManager.primaryIndex;
    const pm = Main.layoutManager.primaryMonitor;
    const actors = global.get_window_actors();
    const idx = actors.indexOf(actor);
    if (idx >= 0) {
        for (let i = idx + 1; i < actors.length; i++) {
            const above = actors[i];
            if (!above.visible)
                continue;
            const w = above.meta_window;
            const mon = w ? w.get_monitor() : -1;
            if (mon >= 0) {
                if (mon !== primary)
                    continue;
            } else if (above.x >= pm.x + pm.width || above.x + above.width <= pm.x) {
                continue;
            }
            if (above.__animationInfo)
                return `above:resize-animation(${fmtWin(w)})`;
            if (above.scale_x !== 1 || above.scale_y !== 1)
                return `above:scale(${fmtWin(w)})`;
            if (above.translation_x !== 0 || above.translation_y !== 0)
                return `above:translation(${fmtWin(w)})`;
            if (above.get_transition('opacity') || above.get_transition('scale-x') || Main.wm._destroying?.has(above))
                return `above:animating(${fmtWin(w)})`;
        }
    }
    return null;
}

/**
 * Normalized [start, end] x-intervals in [0, 1] of the sample strip that
 * are covered by visible windows stacked above `actor`.
 *
 * @param {Meta.WindowActor} actor
 * @param {number} x1 strip left edge
 * @param {number} x2 strip right edge
 * @param {number} y strip top
 * @param {number} h strip height
 * @param {number} pad extra px added on each side of an occluding window
 * @returns {Array<[number, number]>}
 */
export function occludedSpans(actor, x1, x2, y, h, pad) {
    const width = x2 - x1;
    const primary = Main.layoutManager.primaryIndex;
    const actors = global.get_window_actors();
    const idx = actors.indexOf(actor);
    if (idx < 0 || width <= 0)
        return [];

    const spans = [];
    for (let i = idx + 1; i < actors.length; i++) {
        const above = actors[i];
        if (!above.visible)
            continue;
        const w = above.meta_window;
        if (!w || w.minimized || w.get_monitor() !== primary)
            continue;
        const r = w.get_frame_rect();
        if (r.y >= y + h || r.y + r.height <= y)
            continue;
        const ox1 = Math.max(x1, r.x - pad);
        const ox2 = Math.min(x2, r.x + r.width + pad);
        if (ox2 > ox1)
            spans.push([(ox1 - x1) / width, (ox2 - x1) / width]);
    }
    return spans;
}

/** Whether normalized spans cover the whole [0, 1] strip. */
export function isFullyOccluded(spans) {
    if (spans.length === 0)
        return false;
    const sorted = spans.slice().sort((a, b) => a[0] - b[0]);
    let covered = 0;
    for (const [s, e] of sorted) {
        if (s > covered)
            return false;
        if (e > covered)
            covered = e;
    }
    return covered >= 1;
}
