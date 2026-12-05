// SPDX-License-Identifier: GPL-3.0-or-later
//
// Weighted 12-bit histogram used to pick the dominant colour of the strip.

import {EDGE_RATIO, EDGE_WEIGHT} from './constants.js';
import {dbg, debugEnabled} from './debug.js';

// 4 bits per channel histogram, allocated once and reused for every capture.
const histWeight = new Uint32Array(4096);
const histCount = new Uint32Array(4096);
const histSum = new Uint32Array(4096 * 3);

function isOccluded(x, spans) {
    for (let i = 0; i < spans.length; i++) {
        if (x >= spans[i][0] && x < spans[i][1])
            return true;
    }
    return false;
}

function logTopBuckets(width, height, totalWeight) {
    const top = [];
    for (let k = 0; k < 4096; k++) {
        const w = histWeight[k];
        if (w === 0)
            continue;
        if (top.length < 3 || w > top[top.length - 1].w) {
            top.push({k, w});
            top.sort((a, b) => b.w - a.w);
            if (top.length > 3)
                top.pop();
        }
    }
    const summary = top.map(({k, w}) => {
        const c = histCount[k];
        const s = k * 3;
        const rgb = `rgb(${Math.round(histSum[s] / c)},${Math.round(histSum[s + 1] / c)},${Math.round(histSum[s + 2] / c)})`;
        return `${rgb} ${Math.round((w / totalWeight) * 100)}%`;
    }).join(', ');
    dbg(`histogram ${width}x${height} top=[${summary}]`);
}

/**
 * Weighted 12-bit dominant colour extraction.
 * Pixels near the left/right edges and on the top-most rows carry more weight
 * so centered controls (address bar, search entry, active tab) don't override
 * the surrounding chrome that meets the top panel.
 *
 * @param {GdkPixbuf.Pixbuf} pixbuf
 * @param {Array<[number, number]>} [occludedSpans] normalized [start, end] x-ranges to skip
 * @returns {?number[]} [r, g, b] or null when every pixel was skipped
 */
export function dominantColor(pixbuf, occludedSpans = []) {
    const px = pixbuf.read_pixel_bytes().toArray();
    const n = pixbuf.get_n_channels();
    const stride = pixbuf.get_rowstride();
    const width = pixbuf.get_width();
    const height = pixbuf.get_height();
    const leftEdge = Math.floor(width * EDGE_RATIO);
    const rightEdge = width - leftEdge;
    const occluded = occludedSpans.map(([s, e]) => [
        Math.floor(s * width),
        Math.ceil(e * width),
    ]);

    histWeight.fill(0);
    histCount.fill(0);
    histSum.fill(0);

    let best = -1;
    let bestWeight = 0;
    let totalWeight = 0;

    const step = Math.max(1, Math.floor(width / 960));

    for (let row = 0; row < height; row++) {
        // Top-most rows are closest to the panel: weight 2 for first half, 1 below
        const rowWeight = row * 2 < height ? 2 : 1;
        const rowStart = row * stride;
        for (let x = 0; x < width; x += step) {
            if (occluded.length > 0 && isOccluded(x, occluded))
                continue;
            const i = rowStart + x * n;
            const r = px[i], g = px[i + 1], b = px[i + 2];
            const k = ((r & 0xf0) << 4) | (g & 0xf0) | (b >> 4);
            const w = (x < leftEdge || x >= rightEdge ? EDGE_WEIGHT : 1) * rowWeight;
            const weight = histWeight[k] + w;
            histWeight[k] = weight;
            histCount[k]++;
            totalWeight += w;
            const s = k * 3;
            histSum[s] += r;
            histSum[s + 1] += g;
            histSum[s + 2] += b;
            if (weight > bestWeight) {
                bestWeight = weight;
                best = k;
            }
        }
    }

    if (best < 0)
        return null;

    if (debugEnabled && totalWeight > 0)
        logTopBuckets(width, height, totalWeight);

    const s = best * 3;
    const count = histCount[best];
    return [
        Math.round(histSum[s] / count),
        Math.round(histSum[s + 1] / count),
        Math.round(histSum[s + 2] / count),
    ];
}
