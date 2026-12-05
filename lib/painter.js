// SPDX-License-Identifier: GPL-3.0-or-later
//
// Applies the tint to the top panel: background colour, foreground class
// (light/dark text) and the compact class. Only touches the panel when
// something actually changed, except for the inline style which is cheap.

import {prefersDarkText} from './color.js';
import {dbg, fmtColor} from './debug.js';

const ACTIVE_CLASS = 'panel-tint-active';
const COMPACT_CLASS = 'panel-tint-compact';
const DARK_FG_CLASS = 'panel-tint-dark-fg';
const LIGHT_FG_CLASS = 'panel-tint-light-fg';

export class PanelPainter {
    /** @param {St.Widget} panel */
    constructor(panel) {
        this._panel = panel;
        this._fgClass = null;
        this._compact = false;
        this._panel.add_style_class_name(ACTIVE_CLASS);
    }

    destroy() {
        this.render(null);
        this.setCompact(false);
        this._panel.remove_style_class_name(ACTIVE_CLASS);
        this._panel = null;
    }

    setCompact(compact) {
        if (compact === this._compact)
            return;
        this._compact = compact;
        if (compact)
            this._panel.add_style_class_name(COMPACT_CLASS);
        else
            this._panel.remove_style_class_name(COMPACT_CLASS);
        dbg(`compact=${compact}`);
    }

    /** @param {?number[]} color [r, g, b], or null for the default panel */
    render(color) {
        const fgClass = color
            ? (prefersDarkText(color) ? DARK_FG_CLASS : LIGHT_FG_CLASS)
            : null;

        if (fgClass !== this._fgClass) {
            if (this._fgClass)
                this._panel.remove_style_class_name(this._fgClass);
            if (fgClass)
                this._panel.add_style_class_name(fgClass);
            this._fgClass = fgClass;
        }

        this._panel.set_style(color
            ? `background-color: rgb(${color[0]},${color[1]},${color[2]});`
            : null);

        dbg(`render bg=${fmtColor(color)} fg=${fgClass ?? 'default'}`);
    }
}
