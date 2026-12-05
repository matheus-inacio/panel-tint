// SPDX-License-Identifier: GPL-3.0-or-later
//
// Tuning knobs shared across modules.

// ---- sample strip geometry -------------------------------------------------
export const SAMPLE_OFFSET = 1;    // px below the window's top edge
export const SAMPLE_HEIGHT = 3;    // rows sampled (top-most row weighted higher)
export const OCCLUSION_PAD = 4;    // px; avoid drop-shadow / rounded-corner bleed

// ---- dominant colour weighting ---------------------------------------------
export const EDGE_RATIO = 0.25;    // outer 25% on each side gets extra weight
export const EDGE_WEIGHT = 3;      // weight for outer headerbar chrome vs center (1)

// ---- sampling schedule -----------------------------------------------------
export const FOLLOWUP_DELAYS_MS = [1500, 4000]; // 2 follow-up resamples for splash screens
export const MAX_SAMPLES = 1 + FOLLOWUP_DELAYS_MS.length;
export const RETRY_MS = 160;       // wait while a window animates / a modal is up

// ---- cached tint delay -----------------------------------------------------
// GNOME Shell's maximize animation (WINDOW_ANIMATION_TIME) is 250 ms with
// EASE_OUT_QUAD; by 230 ms the window is ~99% of the way to the top bar.
export const MAXIMIZE_TINT_DELAY_MS = 230;
