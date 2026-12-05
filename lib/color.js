// SPDX-License-Identifier: GPL-3.0-or-later
//
// Colour maths: luminance, contrast and equality on [r, g, b] triples.

function srgbToLinear(c) {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(r, g, b) {
    return 0.2126 * srgbToLinear(r) +
        0.7152 * srgbToLinear(g) +
        0.0722 * srgbToLinear(b);
}

const DARK_FG_LUMINANCE = luminance(0x22, 0x22, 0x26); // matches stylesheet

/** WCAG contrast: does dark text read better than white text on [r,g,b]? */
export function prefersDarkText([r, g, b]) {
    const l = luminance(r, g, b) + 0.05;
    return l / (DARK_FG_LUMINANCE + 0.05) > 1.05 / l;
}

export function sameColor(a, b) {
    if (!a || !b)
        return a === b;
    return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}
