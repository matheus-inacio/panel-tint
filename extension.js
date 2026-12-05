// SPDX-License-Identifier: GPL-3.0-or-later
//
// Panel Tint: paints the top bar with the colour of the maximized window
// right below it (GNOME Shell 51 only).
//
// Module layout (lib/):
//  * panelTint.js     orchestrates tracking -> sampling -> painting, owns the
//                     per-window colour cache and the resample schedule
//  * windowTracker.js compositor signals + the window currently followed
//  * stacking.js      window-stack queries: top window, settled?, occlusion
//  * sampler.js       captures the strip under the panel (Shell.Screenshot)
//  * dominantColor.js weighted 12-bit histogram -> dominant colour
//  * painter.js       applies background / fg / compact classes to the panel
//  * color.js         luminance, contrast and colour equality helpers
//  * constants.js     tuning knobs
//  * debug.js         opt-in logging and formatters

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {dbg, detectDebug, setDebugEnabled} from './lib/debug.js';
import {PanelTint} from './lib/panelTint.js';

export default class PanelTintExtension extends Extension {
    enable() {
        setDebugEnabled(detectDebug());
        dbg('enable');
        this._tint = new PanelTint();
    }

    disable() {
        this._tint?.destroy();
        this._tint = null;
        setDebugEnabled(false);
    }
}
