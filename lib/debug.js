// SPDX-License-Identifier: GPL-3.0-or-later
//
// Opt-in debug logging. Enabled with PANEL_TINT_DEBUG=1 or by creating
// /tmp/panel-tint-debug before the extension is enabled.

import GLib from 'gi://GLib';

const DEBUG_FLAG_FILE = '/tmp/panel-tint-debug';

/** Live binding: importers always see the current value. */
export let debugEnabled = false;

export function setDebugEnabled(enabled) {
    debugEnabled = enabled;
}

export function detectDebug() {
    return GLib.getenv('PANEL_TINT_DEBUG') === '1' ||
        GLib.file_test(DEBUG_FLAG_FILE, GLib.FileTest.EXISTS);
}

export function dbg(msg) {
    if (debugEnabled)
        console.log(`[panel-tint] ${msg}`);
}

export function fmtColor(c) {
    return c ? `rgb(${c[0]},${c[1]},${c[2]})` : 'none';
}

export function fmtWin(win) {
    if (!win)
        return 'none';
    return `${win.get_wm_class() ?? '?'} (${win.get_id()})`;
}

export const nowMs = () => GLib.get_monotonic_time() / 1000;
