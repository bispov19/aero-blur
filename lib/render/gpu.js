// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/render/gpu.js — small GPU helpers shared by the glass and the cached
// blur: buffer sizes, shader pipelines, uniforms and offscreen buffers.

import Cogl from 'gi://Cogl';

export const cogl = () => global.stage.context.get_backend().get_cogl_context();

const MAX_PIXELS = 8192;

/** A safe buffer size: a finite whole number between 1 and MAX_PIXELS. */
export function pixels(value) {
    if (!Number.isFinite(value))
        return 1;
    return Math.min(MAX_PIXELS, Math.max(1, Math.ceil(value)));
}

export const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

export function snippetPipeline(declarations, code) {
    const pipeline = Cogl.Pipeline.new(cogl());
    const snippet = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, declarations, '');
    snippet.set_replace(code);
    pipeline.add_snippet(snippet);
    return pipeline;
}

/** Smooth sampling that never reads past the edge of the texture. */
export function linear(pipeline) {
    pipeline.set_layer_filters(0, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
    pipeline.set_layer_wrap_mode(0, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
    return pipeline;
}

export class Uniforms {
    constructor(pipeline, names) {
        this.pipeline = pipeline;
        this._locations = {};
        for (const name of names)
            this._locations[name] = pipeline.get_uniform_location(name);
    }

    set(name, ...values) {
        const location = this._locations[name];
        if (values.length === 1)
            this.pipeline.set_uniform_1f(location, values[0]);
        else
            this.pipeline.set_uniform_float(location, values.length, 1, values);
    }
}

/** An offscreen buffer (texture + framebuffer) of a given pixel size. */
export class Target {
    constructor(width, height) {
        this.width = pixels(width);
        this.height = pixels(height);
        this.texture = Cogl.Texture2D.new_with_size(cogl(), this.width, this.height);
        this.framebuffer = Cogl.Offscreen.new_with_texture(this.texture);
        this.framebuffer.allocate();
        this.framebuffer.orthographic(0, 0, this.width, this.height, 0, 1);
    }

    /** Empties the buffer; runs now, before this frame's nodes draw into it. */
    clear() {
        this.framebuffer.clear4f(Cogl.BufferBit.COLOR, 0, 0, 0, 0);
    }
}

/**
 * A buffer at least this large: the one given when it is large enough,
 * otherwise a new one, a little larger than asked (in steps) so that a
 * widget that grows or shrinks while it animates does not need a new
 * buffer every frame. Buffers never shrink.
 *
 * @param {?Target} target
 * @param {number} width
 * @param {number} height
 * @param {number} step
 * @returns {Target}
 */
export function grow(target, width, height, step) {
    if (target && target.width >= width && target.height >= height)
        return target;
    const up = v => Math.ceil(v / step) * step;
    return new Target(up(Math.max(width, target?.width ?? 0)), up(Math.max(height, target?.height ?? 0)));
}

/**
 * How a blur radius (in pixels) is done: the picture is made smaller first
 * so the radius is at most ~6 small pixels, which the 13-tap passes cover.
 * The dynamic and the cached blur use the same numbers, so a radius looks
 * the same in both modes.
 *
 * @param {number} radius - blur radius in buffer pixels
 * @returns {{downscale: number, sigma: number}}
 */
export function blurPlan(radius) {
    const r = Math.max(0, finite(radius));
    const downscale = Math.max(1, Math.min(16, Math.ceil(r / 6)));
    return {downscale, sigma: Math.max(0.5, r / downscale / 2)};
}
