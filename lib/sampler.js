// SPDX-License-Identifier: GPL-3.0-or-later
//
// Captures the thin strip just under the panel and reduces it to one colour.
//
// Shell.Screenshot.screenshot_area() repaints only that strip offscreen and
// encodes the PNG on a worker thread. (pick_color() looks simpler but leaks a
// cairo surface on every call in Shell 51.)

import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {OCCLUSION_PAD, SAMPLE_HEIGHT, SAMPLE_OFFSET} from './constants.js';
import {dbg, fmtColor, fmtWin, nowMs} from './debug.js';
import {dominantColor} from './dominantColor.js';
import {isFullyOccluded, occludedSpans} from './stacking.js';

Gio._promisify(Shell.Screenshot.prototype, 'screenshot_area');

export class StripSampler {
    constructor() {
        this._screenshot = new Shell.Screenshot();
        this._destroyed = false;
    }

    destroy() {
        this._destroyed = true;
        this._screenshot = null;
    }

    /**
     * Work out which strip of `win` to capture. Synchronous, so the caller
     * can decide whether a capture will actually start.
     *
     * @param {Meta.Window} win
     * @param {Meta.WindowActor} actor
     * @returns {?object} area to pass to capture(), or null if nothing to sample
     */
    area(win, actor) {
        const rect = win.get_frame_rect();
        const mon = Main.layoutManager.primaryMonitor;
        const x1 = Math.max(rect.x, mon.x);
        const x2 = Math.min(rect.x + rect.width, mon.x + mon.width);
        const y = rect.y + SAMPLE_OFFSET;
        const h = Math.min(SAMPLE_HEIGHT, Math.max(1, rect.height - SAMPLE_OFFSET));
        if (x2 <= x1)
            return null;

        const occluded = occludedSpans(actor, x1, x2, y, h, OCCLUSION_PAD);
        if (isFullyOccluded(occluded)) {
            dbg(`sample skipped (strip fully occluded) win=${fmtWin(win)}`);
            return null;
        }

        return {win, x: x1, y, width: x2 - x1, height: h, occluded};
    }

    /**
     * Capture `area` and return its dominant colour.
     *
     * @returns {Promise<?number[]>} [r, g, b], or null if destroyed mid-capture
     *   or every pixel was occluded. Throws if the capture fails.
     */
    async capture({win, x, y, width, height, occluded}) {
        const t0 = nowMs();
        const stream = Gio.MemoryOutputStream.new_resizable();
        await this._screenshot.screenshot_area(x, y, width, height, stream);
        stream.close(null);

        if (this._destroyed)
            return null;

        const tCap = nowMs();
        const input = Gio.MemoryInputStream.new_from_bytes(
            stream.steal_as_bytes());
        const color = dominantColor(
            GdkPixbuf.Pixbuf.new_from_stream(input, null), occluded);
        input.close(null);
        dbg(`sample win=${fmtWin(win)} area=${x},${y} ${width}x${height} occluded=${occluded.length} capture=${(tCap - t0).toFixed(1)}ms analyze=${(nowMs() - tCap).toFixed(1)}ms -> ${fmtColor(color)}`);
        return color;
    }
}
