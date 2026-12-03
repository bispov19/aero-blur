// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/noise.js — the grain on the glass.
//
// One grain texture is made once in memory and shared by every glass layer.
// A layer covers itself with a grid of plain actors that all show that same
// texture, so the grain costs one upload to the GPU and no code or shader
// runs while painting. (St.ImageContent draws an image once, it cannot
// repeat it, hence the grid.)

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import St from 'gi://St';

const TILE = 512;

let content = null;

/**
 * Small deterministic pseudo-random generator (xorshift32), so the grain
 * looks the same every time the extension starts.
 *
 * @param {number} seed
 * @returns {function(): number} values in [0, 1)
 */
function makeRandom(seed) {
    let x = seed >>> 0;
    return () => {
        x ^= x << 13;
        x >>>= 0;
        x ^= x >>> 17;
        x ^= x << 5;
        x >>>= 0;
        return x / 0x100000000;
    };
}

/**
 * The shared grain texture. Half of the pixels lighten and half darken, so
 * the grain does not shift the overall color of the glass.
 *
 * @returns {St.ImageContent}
 */
function getNoiseContent() {
    if (content)
        return content;

    const random = makeRandom(0xAE0B1);
    const pixels = new Uint8Array(TILE * TILE * 4);
    for (let i = 0; i < pixels.length; i += 4) {
        const level = random() < 0.5 ? 0 : 255;
        pixels[i] = pixels[i + 1] = pixels[i + 2] = level;
        pixels[i + 3] = Math.round(random() * 255);
    }

    const coglContext = global.stage.context.get_backend().get_cogl_context();
    content = St.ImageContent.new_with_preferred_size(TILE, TILE);
    content.set_bytes(coglContext, new GLib.Bytes(pixels),
        Cogl.PixelFormat.RGBA_8888, TILE, TILE, TILE * 4);
    return content;
}

/**
 * An actor covered with grain up to the given size (a layer is never larger
 * than its monitor, so the monitor size is enough). The parent clips it.
 *
 * @param {string} name
 * @param {number} width
 * @param {number} height
 * @returns {Clutter.Actor}
 */
export function createNoiseActor(name, width, height) {
    const actor = new Clutter.Actor({name});
    // The tiles never overlap, so opacity can go straight to each of them
    // instead of through an extra offscreen buffer.
    actor.set_offscreen_redirect(0);
    const noise = getNoiseContent();
    for (let y = 0; y < height; y += TILE) {
        for (let x = 0; x < width; x += TILE) {
            const tile = new Clutter.Actor({x, y, width: TILE, height: TILE});
            tile.set_content(noise);
            actor.add_child(tile);
        }
    }
    return actor;
}

/** Drops the shared texture (called from disable()). */
export function releaseNoiseContent() {
    content = null;
}
