// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/render/cachedBlur.js — an actor (the wallpaper, a picture) blurred
// once and kept in a texture.
//
// The blur is Aero Blur's own, the same as the dynamic glass: the actor is
// drawn into a buffer, made smaller (4 samples per pixel), blurred across and
// then down. The result is kept and only drawn again (a texture sampled) on
// later frames, until invalidate() is called or the size or radius changes.
// The work runs as paint nodes inside the first glass that needs it, so the
// first frame already shows the blur.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Graphene from 'gi://Graphene';

import {BLUR_CODE, BLUR_DECLARATIONS, DOWNSCALE_CODE, DOWNSCALE_DECLARATIONS} from './shaders.js';
import {Target, Uniforms, blurPlan, cogl, linear, pixels, snippetPipeline} from './gpu.js';

const box = (x1, y1, x2, y2) => new Clutter.ActorBox({x1, y1, x2, y2});

export class CachedBlur {
    constructor() {
        this._down = linear(snippetPipeline(DOWNSCALE_DECLARATIONS, DOWNSCALE_CODE));
        this._downUniforms = new Uniforms(this._down, ['aero_texel', 'aero_uv_max']);
        this._across = linear(snippetPipeline(BLUR_DECLARATIONS, BLUR_CODE));
        this._acrossUniforms = new Uniforms(this._across, ['aero_step', 'aero_sigma', 'aero_uv_max']);
        this._downward = linear(snippetPipeline(BLUR_DECLARATIONS, BLUR_CODE));
        this._downwardUniforms = new Uniforms(this._downward, ['aero_step', 'aero_sigma', 'aero_uv_max']);
        // Fills the kept buffer (nothing is drawn with it outside the buffer).
        this._keep = linear(Cogl.Pipeline.new(cogl()));
        // Draws the kept blur into a glass.
        this._show = linear(Cogl.Pipeline.new(cogl()));
        this._key = '';
        this._shownAlpha = 255;
        this._valid = false;
        this._full = null;
        this._small = null;
        this._smallBlurred = null;
        this._blurred = null;
    }

    /** The source changed: blur it again the next time it is drawn. */
    invalidate() {
        this._valid = false;
    }

    /**
     * Adds to `parent` the nodes that draw `actor` blurred over `rect`.
     *
     * @param {Clutter.PaintNode} parent - in the coordinates of the actor's parent
     * @param {Clutter.Actor} actor - laid out, painted through an actor node
     * @param {{x: number, y: number, width: number, height: number}} rect -
     *   the part of the actor's parent to blur and draw
     * @param {number} scale - buffer pixels per unit of `rect`
     * @param {number} radius - blur radius in units of `rect`
     * @param {number} [opacity] - 0 to 1
     */
    draw(parent, actor, rect, scale, radius, opacity = 1) {
        const width = pixels(rect.width * scale);
        const height = pixels(rect.height * scale);
        const {downscale, sigma} = blurPlan(radius * scale);
        const key = `${width}x${height}:${sigma.toFixed(3)}:${downscale}`;
        if (key !== this._key) {
            this._allocate(width, height, downscale, sigma);
            this._key = key;
            this._valid = false;
        }
        if (!this._valid) {
            this._render(parent, actor, rect, width, height);
            this._valid = true;
        }

        // Premultiplied: every channel scaled by the opacity.
        const a = Math.round(255 * Math.max(0, Math.min(1, opacity)));
        if (a !== this._shownAlpha) {
            this._show.set_color(new Cogl.Color({red: a, green: a, blue: a, alpha: a}));
            this._shownAlpha = a;
        }
        const show = Clutter.PipelineNode.new(this._show);
        show.add_texture_rectangle(box(rect.x, rect.y, rect.x + rect.width, rect.y + rect.height), 0, 0, 1, 1);
        parent.add_child(show);
    }

    _allocate(width, height, downscale, sigma) {
        const smallW = pixels(width / downscale);
        const smallH = pixels(height / downscale);
        if (!this._full || this._full.width !== width || this._full.height !== height) {
            this._full = new Target(width, height);
            this._down.set_layer_texture(0, this._full.texture);
        }
        if (!this._small || this._small.width !== smallW || this._small.height !== smallH) {
            this._small = new Target(smallW, smallH);
            this._smallBlurred = new Target(smallW, smallH);
            this._blurred = new Target(smallW, smallH);
            this._across.set_layer_texture(0, this._small.texture);
            this._downward.set_layer_texture(0, this._smallBlurred.texture);
            this._keep.set_layer_texture(0, this._blurred.texture);
            this._show.set_layer_texture(0, this._blurred.texture);
        }
        // These buffers are exactly the size in use.
        for (const u of [this._downUniforms, this._acrossUniforms, this._downwardUniforms])
            u.set('aero_uv_max', 1, 1);
        this._downUniforms.set('aero_texel', 1 / width, 1 / height);
        this._acrossUniforms.set('aero_step', 1 / smallW, 0);
        this._acrossUniforms.set('aero_sigma', sigma);
        this._downwardUniforms.set('aero_step', 0, 1 / smallH);
        this._downwardUniforms.set('aero_sigma', sigma);
    }

    // Built inside out: draw the actor into "full"; draw it small into
    // "small"; blur across into "smallBlurred"; blur down into "blurred".
    _render(parent, actor, rect, width, height) {
        const smallW = this._small.width;
        const smallH = this._small.height;
        for (const target of [this._full, this._small, this._smallBlurred, this._blurred])
            target.clear();

        // Renders into "blurred" and draws nothing where it sits.
        const kept = Clutter.LayerNode.new_to_framebuffer(this._blurred.framebuffer, this._keep);
        parent.add_child(kept);

        const downward = Clutter.LayerNode.new_to_framebuffer(this._smallBlurred.framebuffer, this._downward);
        downward.add_rectangle(box(0, 0, smallW, smallH));
        kept.add_child(downward);

        const across = Clutter.LayerNode.new_to_framebuffer(this._small.framebuffer, this._across);
        across.add_rectangle(box(0, 0, smallW, smallH));
        downward.add_child(across);

        const copy = Clutter.LayerNode.new_to_framebuffer(this._full.framebuffer, this._down);
        copy.add_rectangle(box(0, 0, smallW, smallH));
        across.add_child(copy);

        // The actor's parent coordinates -> pixels of "full".
        const matrix = new Graphene.Matrix();
        matrix.init_translate(new Graphene.Point3D({x: -rect.x, y: -rect.y, z: 0}));
        matrix.scale(width / rect.width, height / rect.height, 1);
        const transform = Clutter.TransformNode.new(matrix);
        copy.add_child(transform);
        transform.add_child(Clutter.ActorNode.new(actor, 255));
    }

    destroy() {
        this._full = null;
        this._small = null;
        this._smallBlurred = null;
        this._blurred = null;
    }
}
