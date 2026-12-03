// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/render/glassEffect.js — the glass drawn under a Shell widget.
//
// A Clutter.Effect on the widget (the "target"). When the target is painted,
// the effect first adds its own paint nodes (shadow, then glass) and then lets
// the target paint itself on top. Because it is part of the target's paint,
// the glass follows the target exactly: position, size, opacity and open/close
// animations, without adding actors to Shell layouts.
//
// Static mode: the glass samples a cached, blurred wallpaper (backdrops.js).
// Nothing is blurred again while the wallpaper and the settings stay the same.
//
// Dynamic mode: the glass copies what is on screen behind the target, blurs
// it and draws it. It only runs when the Shell repaints the target (something
// behind or inside it changed); a still screen costs nothing.
//
// Both modes end with the same glass shader (shaders.js), which cuts the
// rounded shape with a soft edge, so corners never leak or look jagged.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import Mtk from 'gi://Mtk';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {
    BLUR_CODE, BLUR_DECLARATIONS, DOWNSCALE_CODE, DOWNSCALE_DECLARATIONS,
    GLASS_CODE, GLASS_DECLARATIONS, SHADOW_CODE, SHADOW_DECLARATIONS,
} from './shaders.js';
import {parseColor} from '../style.js';

const cogl = () => global.stage.context.get_backend().get_cogl_context();

const MAX_PIXELS = 8192;

/** A safe buffer size: a finite whole number between 1 and MAX_PIXELS. */
function pixels(value) {
    if (!Number.isFinite(value))
        return 1;
    return Math.min(MAX_PIXELS, Math.max(1, Math.ceil(value)));
}

const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

function snippetPipeline(declarations, code) {
    const pipeline = Cogl.Pipeline.new(cogl());
    const snippet = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, declarations, '');
    snippet.set_replace(code);
    pipeline.add_snippet(snippet);
    return pipeline;
}

class Uniforms {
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
class Target {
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

let whitePixel = null;
function getWhitePixel() {
    whitePixel ??= Cogl.Texture2D.new_from_data(cogl(), 1, 1,
        Cogl.PixelFormat.RGBA_8888_PRE, 4, new Uint8Array([255, 255, 255, 255]));
    return whitePixel;
}

/** Drops the shared GPU objects (called from disable()). */
export function releaseSharedResources() {
    whitePixel = null;
}

const box = (x1, y1, x2, y2) => new Clutter.ActorBox({x1, y1, x2, y2});

export const GlassEffect = GObject.registerClass(
class AeroBlurGlassEffect extends Clutter.Effect {
    /**
     * @param {object} params
     * @param {BackdropRegistry} params.registry
     * @param {boolean} [params.replace] - draw the glass instead of the target
     *   (for plain placeholder actors)
     */
    _init({registry, replace = false}) {
        super._init();
        this._registry = registry;
        this._replace = replace;
        this._style = null;
        this._options = {mode: 'static', radius: 0, image: ''};
        this._wallpaper = null;
        this._image = null;
        this._imageKey = '';
        this._mask = null;
        this._background = null;
        this._small = null;
        this._smallBlurred = null;
        this._failed = false;
        this._laterId = 0;

        this._glass = snippetPipeline(GLASS_DECLARATIONS, GLASS_CODE);
        this._glass.set_layer_filters(0, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
        this._glassUniforms = new Uniforms(this._glass, ['aero_size', 'aero_radius',
            'aero_brightness', 'aero_tint', 'aero_noise', 'aero_opacity', 'aero_pixel',
            'aero_liquid', 'aero_edge', 'aero_border', 'aero_border_color']);

        this._shadow = snippetPipeline(SHADOW_DECLARATIONS, SHADOW_CODE);
        this._shadow.set_layer_texture(0, getWhitePixel());
        this._shadowUniforms = new Uniforms(this._shadow, ['aero_area', 'aero_box',
            'aero_radius', 'aero_softness', 'aero_spread', 'aero_offset_y', 'aero_color',
            'aero_opacity']);

        // Dynamic blur: the screen copy is made smaller (4 samples per pixel),
        // then blurred across and down. The buffers and pipelines are kept and
        // reused every frame; nothing is allocated while painting.
        const linear = pipeline => {
            pipeline.set_layer_filters(0, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
            pipeline.set_layer_wrap_mode(0, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
            return pipeline;
        };
        this._down = linear(snippetPipeline(DOWNSCALE_DECLARATIONS, DOWNSCALE_CODE));
        this._downUniforms = new Uniforms(this._down, ['aero_texel']);
        this._across = linear(snippetPipeline(BLUR_DECLARATIONS, BLUR_CODE));
        this._acrossUniforms = new Uniforms(this._across, ['aero_step', 'aero_sigma']);
        this._downward = linear(snippetPipeline(BLUR_DECLARATIONS, BLUR_CODE));
        this._downwardUniforms = new Uniforms(this._downward, ['aero_step', 'aero_sigma']);
        this._small = null;
        this._smallBlurred = null;

        this._onBackdropChanged = () => this.queue_repaint();
        registry.addListener(this._onBackdropChanged);
    }

    /**
     * @param {object} style - a resolved style (lib/style.js)
     * @param {object} options
     * @param {string} options.mode - 'static' or 'dynamic'
     * @param {number} options.radius - corner radius in logical pixels
     * @param {string} options.image - picture path, or '' for the wallpaper
     */
    configure(style, options) {
        const oldRadius = this._style?.['blur-radius'];
        this._style = style;
        this._options = {...this._options, ...options};
        if (oldRadius !== style['blur-radius'])
            this._dropBackdrops();
        if (this._imageKey !== `${this._options.image}:${style['blur-radius']}`)
            this._dropImage();
        this._failed = false;
        this._prepareWallpaper();
        // queue_repaint() alone is not enough when an ancestor keeps a cached
        // offscreen copy of the target: redraw the target itself.
        this.queue_repaint();
        this.get_actor()?.queue_redraw();
    }

    get mode() {
        return this._options.mode;
    }

    _dropBackdrops() {
        this._registry.releaseWallpaper(this._wallpaper);
        this._wallpaper = null;
    }

    _dropImage() {
        this._image?.destroy();
        this._image = null;
        this._imageKey = '';
    }

    // Shadow padding around the target, in logical pixels.
    _shadowPadding() {
        const s = this._style;
        if (!s?.shadow)
            return null;
        const reach = Math.max(0, s['shadow-spread']) + Math.max(0, s['shadow-softness']);
        const offset = s['shadow-offset-y'];
        return {
            left: reach,
            right: reach,
            top: Math.max(0, reach - offset),
            bottom: Math.max(0, reach + offset),
        };
    }

    vfunc_modify_paint_volume(volume) {
        const pad = this._shadowPadding();
        if (!pad)
            return true;
        const origin = volume.get_origin();
        volume.set_origin(new Graphene.Point3D({
            x: origin.x - pad.left,
            y: origin.y - pad.top,
            z: origin.z,
        }));
        volume.set_width(volume.get_width() + pad.left + pad.right);
        volume.set_height(volume.get_height() + pad.top + pad.bottom);
        return true;
    }

    vfunc_paint_node(node, paintContext, flags) {
        const actor = this.get_actor();
        if (this._style && !this._failed && actor) {
            try {
                this._paintGlass(node, paintContext, actor);
            } catch (e) {
                // Never take the Shell down: draw the widget without glass.
                this._failed = true;
                console.error('Aero Blur: the glass could not be drawn:', e);
            }
        }
        if (!this._replace || this._failed)
            super.vfunc_paint_node(node, paintContext, flags);
    }

    _paintGlass(node, paintContext, actor) {
        const allocation = actor.get_allocation_box();
        const width = allocation.get_width();
        const height = allocation.get_height();
        if (width < 1 || height < 1)
            return;

        const scale = finite(actor.get_resource_scale(), 1) || 1;
        const pixelWidth = pixels(width * scale);
        const pixelHeight = pixels(height * scale);
        const opacity = actor.get_paint_opacity() / 255;

        this._paintShadow(node, width, height, opacity);

        if (!this._mask || this._mask.width !== pixelWidth || this._mask.height !== pixelHeight) {
            this._mask = new Target(pixelWidth, pixelHeight);
            this._glass.set_layer_texture(0, this._mask.texture);
        }
        this._setGlassUniforms(pixelWidth, pixelHeight, scale, opacity);

        const layer = Clutter.LayerNode.new_to_framebuffer(this._mask.framebuffer, this._glass);
        layer.add_rectangle(box(0, 0, width, height));
        node.add_child(layer);
        this._mask.clear();

        const drawn = this._options.image
            ? this._drawImage(layer, width, height, pixelWidth, pixelHeight)
            : this._options.mode === 'dynamic' &&
              this._drawBehind(layer, paintContext, actor, pixelWidth, pixelHeight);
        if (!drawn)
            this._drawWallpaper(layer, actor, pixelWidth, pixelHeight);
    }

    _setGlassUniforms(pixelWidth, pixelHeight, scale, opacity) {
        const s = this._style;
        const u = this._glassUniforms;
        const tint = parseColor(s['tint-color']);
        const border = parseColor(s['border-color']);
        const radius = Math.max(0, this._options.radius) * scale;
        u.set('aero_size', pixelWidth, pixelHeight);
        u.set('aero_radius', radius);
        u.set('aero_brightness', s.brightness);
        u.set('aero_tint', tint.r / 255, tint.g / 255, tint.b / 255, s['tint-opacity']);
        u.set('aero_noise', s.noise);
        u.set('aero_opacity', opacity * s.opacity);
        u.set('aero_pixel', Math.max(0, s.pixelate) * scale);
        u.set('aero_liquid', s['liquid-glass'] ? s['liquid-intensity'] : 0);
        u.set('aero_edge', Math.max(10, Math.min(48, radius * 0.6 + 10 * scale)));
        u.set('aero_border', s.border ? Math.max(1, Math.round(scale)) : 0);
        u.set('aero_border_color', border.r / 255, border.g / 255, border.b / 255, border.a);
    }

    _paintShadow(node, width, height, opacity) {
        const pad = this._shadowPadding();
        if (!pad)
            return;
        const s = this._style;
        const color = parseColor(s['shadow-color']);
        const areaWidth = width + pad.left + pad.right;
        const areaHeight = height + pad.top + pad.bottom;
        const u = this._shadowUniforms;
        u.set('aero_area', areaWidth, areaHeight);
        u.set('aero_box', pad.left, pad.top, width, height);
        u.set('aero_radius', Math.max(0, this._options.radius));
        u.set('aero_softness', Math.max(0, s['shadow-softness']));
        u.set('aero_spread', Math.max(0, s['shadow-spread']));
        u.set('aero_offset_y', s['shadow-offset-y']);
        const a = color.a;
        u.set('aero_color', color.r / 255 * a, color.g / 255 * a, color.b / 255 * a, a);
        u.set('aero_opacity', opacity);

        const shadow = Clutter.PipelineNode.new(this._shadow);
        shadow.add_texture_rectangle(
            box(-pad.left, -pad.top, width + pad.right, height + pad.bottom), 0, 0, 1, 1);
        node.add_child(shadow);
    }

    // The backdrop of the target's monitor, taken ahead of painting when
    // possible: a new one needs one layout pass before it can be drawn.
    _prepareWallpaper() {
        const actor = this.get_actor();
        if (!actor || !this._style)
            return null;
        const monitorIndex = Math.max(0, Main.layoutManager.findIndexForActor(actor));
        if (!this._registry.owns(this._wallpaper) || this._wallpaper.monitorIndex !== monitorIndex) {
            this._registry.releaseWallpaper(this._wallpaper);
            this._wallpaper = this._registry.acquireWallpaper(monitorIndex, this._style['blur-radius']);
            if (this._wallpaper)
                this._wallpaper.monitorIndex = monitorIndex;
        }
        return this._wallpaper;
    }

    _repaintSoon() {
        if (this._laterId)
            return;
        this._laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._laterId = 0;
            this.queue_repaint();
            return false;
        });
    }

    // Static: draw this target's piece of the shared blurred wallpaper.
    _drawWallpaper(layer, actor, pixelWidth, pixelHeight) {
        if (!this._prepareWallpaper()?.ready) {
            this._repaintSoon();
            return;
        }

        // Stage coordinates -> pixels of our buffer. The extents follow the
        // target's real on-screen box, including open/close animations.
        const extents = actor.get_transformed_extents();
        const ex = extents.get_x();
        const ey = extents.get_y();
        const ew = Math.max(1, extents.get_width());
        const eh = Math.max(1, extents.get_height());
        const matrix = new Graphene.Matrix();
        matrix.init_translate(new Graphene.Point3D({x: -ex, y: -ey, z: 0}));
        matrix.scale(pixelWidth / ew, pixelHeight / eh, 1);

        const transform = Clutter.TransformNode.new(matrix);
        layer.add_child(transform);
        transform.add_child(Clutter.ActorNode.new(this._wallpaper.actor, 255));
        // Which way the glass was last drawn (read by the tests).
        this.lastPath = 'static';
    }

    _drawImage(layer, width, height, pixelWidth, pixelHeight) {
        const key = `${this._options.image}:${this._style['blur-radius']}`;
        if (this._imageKey !== key) {
            this._dropImage();
            this._image = this._registry.createImage(this._options.image,
                this._style['blur-radius'], () => this.queue_repaint());
            this._imageKey = key;
        }
        this._image.setSize(width, height);
        if (!this._image.ready) {
            // Still loading: the loader repaints us when done. Loaded but not
            // laid out yet at this size: try again next frame.
            if (this._image.loaded)
                this._repaintSoon();
            return false;
        }

        const matrix = new Graphene.Matrix();
        matrix.init_scale(pixelWidth / width, pixelHeight / height, 1);
        const transform = Clutter.TransformNode.new(matrix);
        layer.add_child(transform);
        transform.add_child(Clutter.ActorNode.new(this._image.actor, 255));
        return true;
    }

    // Dynamic: copy the screen behind the target, blur it, draw it.
    _drawBehind(layer, paintContext, actor, pixelWidth, pixelHeight) {
        const framebuffer = paintContext.get_framebuffer();
        const source = this._screenSource(framebuffer, actor);
        if (!source) {
            // Painted into another buffer (an animation or a parent effect):
            // the screen behind is not there, so use the static glass.
            this.lastPath = 'static-fallback';
            return false;
        }
        const {layout, viewScale} = source;
        const extents = actor.get_transformed_extents();
        const srcX = Math.round(finite((extents.get_x() - layout.x) * viewScale));
        const srcY = Math.round(finite((extents.get_y() - layout.y) * viewScale));
        const srcW = pixels(extents.get_width() * viewScale);
        const srcH = pixels(extents.get_height() * viewScale);

        const fbWidth = framebuffer.get_width();
        const fbHeight = framebuffer.get_height();
        const x1 = Math.max(0, srcX);
        const y1 = Math.max(0, srcY);
        const x2 = Math.min(fbWidth, srcX + srcW);
        const y2 = Math.min(fbHeight, srcY + srcH);
        // The glass is not on this monitor (only its shadow is): nothing to
        // draw here; the empty buffer keeps the glass invisible.
        if (x2 <= x1 || y2 <= y1)
            return true;

        this._repaintWholeIfPartial(paintContext, actor, layout, viewScale, x1, y1, x2, y2);

        // Downscale so that the blur radius is at most ~6 small pixels: the
        // 13-tap passes then cover it, and they run on a small image.
        const radius = Math.max(0, finite(this._style['blur-radius'])) * viewScale;
        const downscale = Math.max(1, Math.min(16, Math.ceil(radius / 6)));
        const smallW = pixels(srcW / downscale);
        const smallH = pixels(srcH / downscale);
        const sigma = Math.max(0.5, radius / downscale / 2);

        if (!this._background || this._background.width !== srcW || this._background.height !== srcH) {
            this._background = new Target(srcW, srcH);
            this._down.set_layer_texture(0, this._background.texture);
        }
        if (!this._small || this._small.width !== smallW || this._small.height !== smallH) {
            this._small = new Target(smallW, smallH);
            this._smallBlurred = new Target(smallW, smallH);
            this._across.set_layer_texture(0, this._small.texture);
            this._downward.set_layer_texture(0, this._smallBlurred.texture);
        }
        this._downUniforms.set('aero_texel', 1 / srcW, 1 / srcH);
        this._acrossUniforms.set('aero_step', 1 / smallW, 0);
        this._acrossUniforms.set('aero_sigma', sigma);
        this._downwardUniforms.set('aero_step', 0, 1 / smallH);
        this._downwardUniforms.set('aero_sigma', sigma);
        this._background.clear();
        this._small.clear();
        this._smallBlurred.clear();

        // Built inside out: blit the screen into "background"; draw it small
        // into "small"; blur across into "smallBlurred"; blur down while
        // drawing it at full size into the glass.
        const downward = Clutter.LayerNode.new_to_framebuffer(this._smallBlurred.framebuffer, this._downward);
        downward.add_rectangle(box(0, 0, pixelWidth, pixelHeight));
        layer.add_child(downward);

        const across = Clutter.LayerNode.new_to_framebuffer(this._small.framebuffer, this._across);
        across.add_rectangle(box(0, 0, smallW, smallH));
        downward.add_child(across);

        const copy = Clutter.LayerNode.new_to_framebuffer(this._background.framebuffer, this._down);
        copy.add_rectangle(box(0, 0, smallW, smallH));
        across.add_child(copy);

        this.lastPath = 'dynamic';
        const blit = Clutter.BlitNode.new(framebuffer);
        blit.add_blit_rectangle(x1, y1, x1 - srcX, y1 - srcY, x2 - x1, y2 - y1);
        copy.add_child(blit);
        return true;
    }

    /**
     * Where the screen behind the target can be read: a monitor's framebuffer
     * while the Shell paints the screen, or a whole-stage buffer while it
     * paints a screenshot (the screenshot tool always captures the whole
     * stage first, so dynamic glass looks right in screenshots too).
     *
     * @returns {?{layout: {x: number, y: number}, viewScale: number}}
     */
    _screenSource(framebuffer, actor) {
        // Any monitor's view: a shadow can reach into a monitor the glass is
        // not on, and the Shell then paints the target there too.
        const view = global.stage.peek_stage_views().find(v => v.get_framebuffer() === framebuffer);
        if (view) {
            if (view.get_transform() !== Mtk.MonitorTransform.NORMAL)
                return null;
            const layout = new Mtk.Rectangle();
            view.get_layout(layout);
            return {layout, viewScale: finite(view.get_scale(), 1) || 1};
        }
        const stageWidth = global.stage.width;
        const stageHeight = global.stage.height;
        const scale = framebuffer.get_width() / stageWidth;
        if (stageWidth > 0 && Number.isFinite(scale) && scale > 0 &&
            Math.abs(framebuffer.get_height() - stageHeight * scale) < 2)
            return {layout: {x: 0, y: 0}, viewScale: scale};
        return null;
    }

    // When the Shell repaints only part of the target, the rest of the copied
    // screen still holds the previous frame (with this glass on it). Ask for
    // one full repaint of the target so the next frame is clean.
    _repaintWholeIfPartial(paintContext, actor, layout, viewScale, x1, y1, x2, y2) {
        const clip = paintContext.get_redraw_clip();
        if (!clip || this._laterId)
            return;
        const rect = new Mtk.Rectangle({
            x: Math.floor(x1 / viewScale + layout.x),
            y: Math.floor(y1 / viewScale + layout.y),
            width: Math.ceil((x2 - x1) / viewScale),
            height: Math.ceil((y2 - y1) / viewScale),
        });
        if (rect.width < 1 || rect.height < 1 || clip.contains_rectangle(rect) === Mtk.RegionOverlap.IN)
            return;
        // Redraw only the glass itself, not the shadow area around it.
        this._laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._laterId = 0;
            const box = actor.get_allocation_box();
            actor.queue_redraw_with_clip(new Mtk.Rectangle({
                x: 0, y: 0, width: Math.ceil(box.get_width()), height: Math.ceil(box.get_height()),
            }));
            return false;
        });
    }

    vfunc_set_actor(actor) {
        super.vfunc_set_actor(actor);
        if (!actor)
            this._release();
    }

    _release() {
        if (this._laterId) {
            global.compositor.get_laters().remove(this._laterId);
            this._laterId = 0;
        }
        this._dropBackdrops();
        this._dropImage();
        this._mask = null;
        this._background = null;
        this._small = null;
        this._smallBlurred = null;
    }

    destroyGlass() {
        this._registry.removeListener(this._onBackdropChanged);
        this._release();
        this.get_actor()?.remove_effect(this);
    }
});
