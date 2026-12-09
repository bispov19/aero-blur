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
// Static mode: the glass samples a cached, blurred wallpaper (backdrops.js,
// cachedBlur.js). Nothing is blurred again while the wallpaper and the
// settings stay the same. Both modes use the same blur, so a radius looks the
// same in each.
//
// Dynamic mode: the glass copies what is on screen behind the target, blurs
// it and draws it. It only runs when the Shell repaints the target (something
// behind or inside it changed); a still screen costs nothing.
//
// The dynamic blur is kept: while nothing behind the target changed (see
// damage.js) and only the target itself is redrawn (a slider moving inside a
// popup), the kept blur is drawn again instead of blurring the screen again.
// The kept blur also stands in when the target is painted into an offscreen
// buffer where the screen cannot be read. While a popup fades in, its blur
// grows with it ("frosting over") instead of appearing at full strength.
//
// Both modes end with the same glass shader (shaders.js), which cuts the
// rounded shape (a radius per corner) with a soft edge, so corners never
// leak or look jagged.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';
import Mtk from 'gi://Mtk';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {
    BLUR_CODE, BLUR_DECLARATIONS, DOWNSCALE_CODE, DOWNSCALE_DECLARATIONS,
    SHADOW_CODE, SHADOW_DECLARATIONS, glassShader,
} from './shaders.js';
import {effectOrder, parseColor} from '../style.js';
import {Target, Uniforms, blurPlan, cogl, finite, grow, linear, pixels, snippetPipeline} from './gpu.js';

const GLASS_UNIFORM_NAMES = ['aero_size', 'aero_radii', 'aero_brightness', 'aero_contrast',
    'aero_saturation', 'aero_tint', 'aero_noise', 'aero_opacity', 'aero_pixel', 'aero_border',
    'aero_border_color', 'aero_liquid', 'aero_bezel', 'aero_curve', 'aero_thickness', 'aero_glare',
    'aero_glare_dir', 'aero_glare_width', 'aero_two_sided', 'aero_specular', 'aero_edge_shadow',
    'aero_edge_glow', 'aero_dispersion', 'aero_sheen', 'aero_luma_max', 'aero_luma_min', 'aero_fade',
    'aero_veil', 'aero_veil_on', 'aero_veil_color', 'aero_solid'];

// One compiled glass program per (effect order, tint blend); each effect
// takes a copy, which shares the program but keeps its own uniforms.
const glassTemplates = new Map();
function glassPipeline(order, blend) {
    const key = `${order.join(',')}|${blend}`;
    let template = glassTemplates.get(key);
    if (!template) {
        const {declarations, code} = glassShader(order, blend);
        template = snippetPipeline(declarations, code);
        template.set_layer_filters(0, Cogl.PipelineFilter.LINEAR, Cogl.PipelineFilter.LINEAR);
        glassTemplates.set(key, template);
    }
    return {key, pipeline: template.copy()};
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
    glassTemplates.clear();
}

const box = (x1, y1, x2, y2) => new Clutter.ActorBox({x1, y1, x2, y2});

// Dynamic glass that moves (opens, closes, slides): the blur covers this
// much more around it (logical pixels, or a share of its size, the larger),
// so the next frames of the motion reuse it.
const MOTION_MARGIN = 24;
const MOTION_GROWTH = 0.06;
// Buffers grow in these steps (buffer pixels).
const BUFFER_STEP = 64;
const SMALL_STEP = 16;

export const GlassEffect = GObject.registerClass(
class AeroBlurGlassEffect extends Clutter.Effect {
    /**
     * @param {object} params
     * @param {BackdropRegistry} params.registry
     * @param {boolean} [params.replace] - draw the glass instead of the target
     *   (for plain placeholder actors)
     */
    _init({registry, replace = false, damage = null}) {
        super._init();
        this._registry = registry;
        this._damage = damage ?? registry.damage;
        this._replace = replace;
        this._style = null;
        this._options = {
            mode: 'static', radius: 0, corners: [1, 1, 1, 1], image: '', imageMode: 'cover',
            imageBlend: 1, fade: 'off', lumaMax: 1, lumaMin: 0,
        };
        this._wallpaper = null;
        this._image = null;
        this._imageKey = '';
        this._mask = null;
        this._background = null;
        this._small = null;
        this._smallBlurred = null;
        this._failed = false;
        this._laterId = 0;

        this._glassKey = '';
        this._glass = null;
        this._glassUniforms = null;

        this._shadow = snippetPipeline(SHADOW_DECLARATIONS, SHADOW_CODE);
        this._shadow.set_layer_texture(0, getWhitePixel());
        this._shadowUniforms = new Uniforms(this._shadow, ['aero_area', 'aero_box',
            'aero_radius', 'aero_softness', 'aero_spread', 'aero_offset_y', 'aero_color',
            'aero_opacity']);

        // Dynamic blur: the screen copy is made smaller (4 samples per pixel),
        // then blurred across and down. The buffers and pipelines are kept and
        // reused every frame; nothing is allocated while painting.
        this._down = linear(snippetPipeline(DOWNSCALE_DECLARATIONS, DOWNSCALE_CODE));
        this._downUniforms = new Uniforms(this._down, ['aero_texel', 'aero_uv_max']);
        this._across = linear(snippetPipeline(BLUR_DECLARATIONS, BLUR_CODE));
        this._acrossUniforms = new Uniforms(this._across, ['aero_step', 'aero_sigma', 'aero_uv_max']);
        this._downward = linear(snippetPipeline(BLUR_DECLARATIONS, BLUR_CODE));
        this._downwardUniforms = new Uniforms(this._downward, ['aero_step', 'aero_sigma', 'aero_uv_max']);
        this._up = linear(Cogl.Pipeline.new(cogl()));
        // Fills "blurred" (a layer that draws nothing where it sits).
        this._keep = Cogl.Pipeline.new(cogl());
        this._small = null;
        this._smallBlurred = null;
        this._blurred = null;
        this._blurredKey = '';
        // Frozen mode (options.freeze): blurred once, then only drawn again.
        this._frozen = false;
        this._frozenStage = null;
        this._borrowPipe = null;

        // A backdrop changed or was made again (monitors, scale): take the
        // new one now, so it is laid out and ready before this glass is next
        // drawn (a glass first shown later, like the folder tiles in the app
        // grid, would otherwise be drawn empty for a frame).
        this._onBackdropChanged = () => {
            if (this._style && this.get_actor())
                this._prepareWallpaper();
            this.queue_repaint();
        };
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
        const order = effectOrder(style['effect-order']);
        const blend = style['tint-blend'] ?? 'normal';
        if (this._glassKey !== `${order.join(',')}|${blend}`) {
            const {key, pipeline} = glassPipeline(order, blend);
            this._glassKey = key;
            this._glass = pipeline;
            this._glassUniforms = new Uniforms(pipeline, GLASS_UNIFORM_NAMES);
            if (this._mask)
                this._glass.set_layer_texture(0, this._mask.texture);
        }
        this._blurredKey = '';
        this._frozen = false;
        if (oldRadius !== style['blur-radius'])
            this._dropBackdrops();
        if (this._imageKey !== this._imageCacheKey())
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

    _imageCacheKey() {
        return `${this._options.image}:${this._style?.['blur-radius']}:${this._options.imageMode}`;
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

        if (!this._mask || this._mask.width !== pixelWidth || this._mask.height !== pixelHeight) {
            this._mask = new Target(pixelWidth, pixelHeight);
            this._glass.set_layer_texture(0, this._mask.texture);
        }
        this._setGlassUniforms(pixelWidth, pixelHeight, scale, opacity);
        this._glass.set_layer_texture(0, this._mask.texture);

        const layer = Clutter.LayerNode.new_to_framebuffer(this._mask.framebuffer, this._glass);
        layer.add_rectangle(box(0, 0, width, height));
        node.add_child(layer);
        this._mask.clear();

        // A picture covering the whole glass replaces the backdrop; a partly
        // see-through picture is drawn over it.
        const blend = this._options.image ? Math.min(1, Math.max(0, this._options.imageBlend)) : 0;
        if (blend < 1) {
            const drawn = this._drawBorrowed(layer, actor, pixelWidth, pixelHeight) ||
                (this._options.mode === 'dynamic' &&
                this._drawBehind(layer, paintContext, actor, pixelWidth, pixelHeight, opacity));
            if (!drawn)
                this._drawWallpaper(layer, actor, pixelWidth, pixelHeight);
        }
        if (blend > 0 && !this._drawImage(layer, width, height, pixelWidth, pixelHeight, blend) &&
            blend >= 1)
            this._drawWallpaper(layer, actor, pixelWidth, pixelHeight);

        // The shadow comes after the glass: the dynamic glass copies the
        // screen behind it, and a shadow drawn first was copied too and
        // blurred into the glass's own edge (a dark smudge along the sides
        // over bright windows). It is only drawn outside the glass shape.
        this._paintShadow(node, width, height, opacity);
    }

    _setGlassUniforms(pixelWidth, pixelHeight, scale, opacity) {
        const s = this._style;
        const o = this._options;
        const u = this._glassUniforms;
        const tint = parseColor(s['tint-color']);
        const border = parseColor(s['border-color']);
        const radius = Math.max(0, o.radius) * scale;
        const [tl, tr, br, bl] = o.corners;
        const angle = (s['liquid-glare-angle'] ?? -60) * Math.PI / 180;
        u.set('aero_size', pixelWidth, pixelHeight);
        u.set('aero_radii', radius * tl, radius * tr, radius * br, radius * bl);
        u.set('aero_brightness', s.brightness);
        u.set('aero_contrast', s.contrast ?? 1);
        u.set('aero_saturation', s.saturation ?? 1);
        u.set('aero_tint', tint.r / 255, tint.g / 255, tint.b / 255, s['tint-opacity']);
        u.set('aero_noise', s.noise);
        u.set('aero_opacity', opacity * s.opacity);
        u.set('aero_pixel', Math.max(0, s.pixelate) * scale);
        u.set('aero_border', s.border ? Math.max(1, Math.round(scale)) : 0);
        u.set('aero_border_color', border.r / 255, border.g / 255, border.b / 255, border.a);
        u.set('aero_liquid', s['liquid-glass'] ? s['liquid-intensity'] : 0);
        u.set('aero_bezel', Math.max(1, s['liquid-bezel'] ?? 24) * scale);
        u.set('aero_curve', s['liquid-curve'] ?? 2);
        u.set('aero_thickness', s['liquid-thickness'] ?? 0);
        u.set('aero_glare', s['liquid-glare'] ?? 0.6);
        u.set('aero_glare_dir', Math.cos(angle), Math.sin(angle));
        u.set('aero_glare_width', s['liquid-glare-width'] ?? 1);
        u.set('aero_two_sided', s['liquid-two-sided'] ? 1 : 0);
        u.set('aero_specular', s['liquid-specular'] ?? 0);
        u.set('aero_edge_shadow', s['liquid-edge-shadow'] ?? 0);
        u.set('aero_edge_glow', s['liquid-edge-glow'] ?? 0);
        u.set('aero_dispersion', s['liquid-dispersion'] ?? 0);
        u.set('aero_sheen', s['liquid-sheen'] ?? 0);
        u.set('aero_luma_max', o.lumaMax ?? 1);
        u.set('aero_luma_min', o.lumaMin ?? 0);
        u.set('aero_fade', o.fade === 'down' ? 1 : o.fade === 'up' ? -1 : 0);
        const veil = o.veilColor ?? [0.118, 0.118, 0.129];
        u.set('aero_veil', Math.max(0, s.veil ?? 0));
        u.set('aero_veil_on', o.veilOn ? 1 : 0);
        u.set('aero_veil_color', veil[0], veil[1], veil[2]);
        // The frozen blur behind an open folder, and the folder's glass
        // drawn from it, stand for what is behind: opaque.
        u.set('aero_solid', o.freeze || o.borrow ? 1 : 0);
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
        u.set('aero_radius', Math.max(0, this._options.radius) * Math.max(...this._options.corners));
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
        this._wallpaper.draw(transform);
        // Which way the glass was last drawn (read by the tests).
        this.lastPath = 'static';
    }

    _drawImage(layer, width, height, pixelWidth, pixelHeight, blend) {
        const key = this._imageCacheKey();
        if (this._imageKey !== key) {
            this._dropImage();
            this._image = this._registry.createImage(this._options.image,
                this._style['blur-radius'], this._options.imageMode, () => this.queue_repaint());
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
        this._image.draw(transform, pixelWidth / width, blend);
        this.lastPath = 'image';
        return true;
    }

    // Dynamic: copy the screen behind the target, blur it, draw it.
    _drawBehind(layer, paintContext, actor, pixelWidth, pixelHeight, opacity) {
        const framebuffer = paintContext.get_framebuffer();
        const source = this._screenSource(framebuffer, actor);
        if (!source) {
            // Painted into another buffer (an animation or a parent effect):
            // the screen behind is not there. Show the last dynamic blur if
            // there is one, else the static glass.
            if (this._drawKeptBlur(layer, pixelWidth, pixelHeight)) {
                this.lastPath = 'dynamic-kept';
                return true;
            }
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

        // Only part of the glass is redrawn this frame: the rest of the
        // screen copy would hold the previous frame (with this glass already
        // on it). Keep showing the kept blur and ask for one whole redraw.
        const whole = this._wholeRedraw(paintContext, layout, viewScale, x1, y1, x2, y2);
        if (!whole)
            this._repaintWholeSoon(actor);

        // Frozen: what is behind does not change while this glass is shown
        // (the app grid behind an open folder). It is blurred once, from a
        // frame where the whole glass was redrawn (never from leftovers of an
        // earlier frame), and only drawn again after that.
        const freeze = Boolean(this._options.freeze);
        if (freeze) {
            if (this._frozen && this._drawKeptBlur(layer, pixelWidth, pixelHeight, srcX, srcY, srcW, srcH)) {
                this.lastPath = 'frozen';
                return true;
            }
            if (!whole) {
                this.lastPath = 'waiting';
                return true;
            }
        }

        // Downscale so that the blur radius is at most ~6 small pixels: the
        // 13-tap passes then cover it, and they run on a small image. The
        // radius stays the same while the glass fades in or out (the glass
        // fades with the widget), so the blur can be reused while it moves.
        const fullRadius = Math.max(0, finite(this._style['blur-radius'])) * viewScale;
        const {downscale, sigma} = blurPlan(fullRadius);

        // Moving: the box changed since the last frame, or the widget is
        // fading (opening or closing). Then the blur is made for a slightly
        // larger area around it, once, and the next frames draw their part
        // of it while the box stays inside and nothing behind changes. A
        // popup's opening (a little growth, a small slide, a fade) costs one
        // blur instead of one per frame, and opening it again over the same
        // screen costs none.
        const here = [srcX, srcY, srcW, srcH];
        const moving = opacity < 1 || !this._lastBox || here.some((v, i) => v !== this._lastBox[i]);
        this._lastBox = here;
        const region = this._region;
        const inside = region && srcX >= region.x && srcY >= region.y &&
            srcX + srcW <= region.x + region.width && srcY + srcH <= region.y + region.height;
        const reusable = inside && region.fbWidth === fbWidth && region.sigma === sigma &&
            region.downscale === downscale && (!whole || this._damage?.generation === this._blurredGeneration);
        if (reusable && this._drawKeptBlur(layer, pixelWidth, pixelHeight, srcX, srcY, srcW, srcH)) {
            this.lastPath = 'dynamic-kept';
            return true;
        }

        const margin = moving && !freeze
            ? Math.round(Math.max(MOTION_MARGIN * viewScale, Math.max(srcW, srcH) * MOTION_GROWTH)) : 0;
        // The margin stops at the edge of the screen: past it there is
        // nothing to read, and blurring that emptiness in would leave a
        // see-through fringe on the glass along the screen edge.
        const rx = Math.max(Math.min(0, srcX), srcX - margin);
        const ry = Math.max(Math.min(0, srcY), srcY - margin);
        const rw = Math.min(Math.max(fbWidth, srcX + srcW), srcX + srcW + margin) - rx;
        const rh = Math.min(Math.max(fbHeight, srcY + srcH), srcY + srcH + margin) - ry;
        const bx1 = Math.max(0, rx);
        const by1 = Math.max(0, ry);
        const bx2 = Math.min(fbWidth, rx + rw);
        const by2 = Math.min(fbHeight, ry + rh);
        const smallW = pixels(rw / downscale);
        const smallH = pixels(rh / downscale);

        // The buffers only grow (in steps): a widget that changes size while
        // it animates uses a part of them, and no buffer is made per frame.
        const background = grow(this._background, rw, rh, BUFFER_STEP);
        if (background !== this._background) {
            this._background = background;
            this._down.set_layer_texture(0, background.texture);
        }
        const small = grow(this._small, smallW, smallH, SMALL_STEP);
        if (small !== this._small) {
            this._small = small;
            this._smallBlurred = new Target(small.width, small.height);
            this._blurred = new Target(small.width, small.height);
            this._across.set_layer_texture(0, small.texture);
            this._downward.set_layer_texture(0, this._smallBlurred.texture);
            this._up.set_layer_texture(0, this._blurred.texture);
        }
        const bw = background.width;
        const bh = background.height;
        const sw = small.width;
        const sh = small.height;
        this._downUniforms.set('aero_texel', 1 / bw, 1 / bh);
        this._downUniforms.set('aero_uv_max', (rw - 0.5) / bw, (rh - 0.5) / bh);
        this._acrossUniforms.set('aero_step', 1 / sw, 0);
        this._acrossUniforms.set('aero_sigma', sigma);
        this._acrossUniforms.set('aero_uv_max', (smallW - 0.5) / sw, (smallH - 0.5) / sh);
        this._downwardUniforms.set('aero_step', 0, 1 / sh);
        this._downwardUniforms.set('aero_sigma', sigma);
        this._downwardUniforms.set('aero_uv_max', (smallW - 0.5) / sw, (smallH - 0.5) / sh);
        for (const target of [this._background, this._small, this._smallBlurred, this._blurred])
            target.clear();

        // Built inside out: blit the screen into "background"; draw it small
        // into "small"; blur across into "smallBlurred"; blur down into
        // "blurred" (kept for later frames). "blurred" is then drawn into
        // the glass (the part under the glass).
        const kept = Clutter.LayerNode.new_to_framebuffer(this._blurred.framebuffer, this._keep);
        layer.add_child(kept);

        const downward = Clutter.LayerNode.new_to_framebuffer(this._smallBlurred.framebuffer, this._downward);
        downward.add_texture_rectangle(box(0, 0, smallW, smallH), 0, 0, smallW / sw, smallH / sh);
        kept.add_child(downward);

        const across = Clutter.LayerNode.new_to_framebuffer(this._small.framebuffer, this._across);
        across.add_texture_rectangle(box(0, 0, smallW, smallH), 0, 0, smallW / sw, smallH / sh);
        downward.add_child(across);

        const copy = Clutter.LayerNode.new_to_framebuffer(this._background.framebuffer, this._down);
        copy.add_texture_rectangle(box(0, 0, smallW, smallH), 0, 0, rw / bw, rh / bh);
        across.add_child(copy);

        if (bx2 > bx1 && by2 > by1) {
            const blit = Clutter.BlitNode.new(framebuffer);
            blit.add_blit_rectangle(bx1, by1, bx1 - rx, by1 - ry, bx2 - bx1, by2 - by1);
            copy.add_child(blit);
        }

        this._region = {x: rx, y: ry, width: rw, height: rh, smallW, smallH, fbWidth, sigma, downscale};
        this._blurredKey = 'kept';
        this._blurredGeneration = this._damage?.generation;
        if (freeze) {
            this._frozen = true;
            this._frozenStage = {
                x: rx / viewScale + layout.x, y: ry / viewScale + layout.y,
                width: Math.max(1, rw / viewScale), height: Math.max(1, rh / viewScale),
            };
        }
        this._drawKeptBlur(layer, pixelWidth, pixelHeight, srcX, srcY, srcW, srcH);
        this.lastPath = 'dynamic';
        return true;
    }

    /** Frozen mode: blur again on the next frame (what is behind changed). */
    refreeze() {
        this._frozen = false;
        this._blurredKey = '';
        this.queue_repaint();
    }

    /**
     * Draws the part of this glass's frozen blur that lies under another
     * glass (so that glass needs no blur of its own).
     *
     * @param {Clutter.PaintNode} layer - the other glass's buffer
     * @param {Graphene.Rect} extents - the other glass on the stage
     * @param {number} pixelWidth
     * @param {number} pixelHeight
     * @param {Cogl.Pipeline} pipeline - the other glass's drawing pipeline
     * @returns {boolean} whether it was drawn
     */
    drawFrozenRegion(layer, extents, pixelWidth, pixelHeight, pipeline) {
        const f = this._frozenStage;
        if (!this._frozen || !this._blurred || !f)
            return false;
        const s1 = (extents.get_x() - f.x) / f.width;
        const t1 = (extents.get_y() - f.y) / f.height;
        const s2 = (extents.get_x() + extents.get_width() - f.x) / f.width;
        const t2 = (extents.get_y() + extents.get_height() - f.y) / f.height;
        if (![s1, t1, s2, t2].every(Number.isFinite))
            return false;
        // The buffer can be larger than the part in use.
        const us = this._region ? this._region.smallW / this._blurred.width : 1;
        const vs = this._region ? this._region.smallH / this._blurred.height : 1;
        pipeline.set_layer_texture(0, this._blurred.texture);
        const node = Clutter.PipelineNode.new(pipeline);
        node.add_texture_rectangle(box(0, 0, pixelWidth, pixelHeight), s1 * us, t1 * vs, s2 * us, t2 * vs);
        layer.add_child(node);
        return true;
    }

    // Borrowing (options.borrow): the glass under an open app folder draws
    // the frozen blur of the glass behind the folder, darkened like the shade
    // between them (options.borrowDim, 0 to 1). One blur for both.
    _drawBorrowed(layer, actor, pixelWidth, pixelHeight) {
        const lender = this._options.borrow?.();
        if (!lender || lender === this)
            return false;
        this._borrowPipe ??= linear(Cogl.Pipeline.new(cogl()));
        const k = 1 - Math.min(1, Math.max(0, this._options.borrowDim?.() ?? 0));
        this._borrowPipe.set_color(new Cogl.Color({
            red: Math.round(255 * k), green: Math.round(255 * k), blue: Math.round(255 * k), alpha: 255,
        }));
        if (!lender.drawFrozenRegion(layer, actor.get_transformed_extents(), pixelWidth, pixelHeight, this._borrowPipe))
            return false;
        this.lastPath = 'borrowed';
        return true;
    }

    // Draws the part of the kept blur under the glass. The box is where
    // the glass is now, in screen buffer pixels; without one, the part used
    // last time (the glass is painted elsewhere, like into an animation
    // buffer, where the screen cannot be read).
    _drawKeptBlur(layer, pixelWidth, pixelHeight, x, y, width, height) {
        const r = this._region;
        if (!this._blurred || !this._blurredKey || !r)
            return false;
        if (x !== undefined)
            this._keptPart = [x, y, width, height];
        const [px, py, pw, ph] = this._keptPart ?? [r.x, r.y, r.width, r.height];
        const us = r.smallW / this._blurred.width / r.width;
        const vs = r.smallH / this._blurred.height / r.height;
        const node = Clutter.PipelineNode.new(this._up);
        node.add_texture_rectangle(box(0, 0, pixelWidth, pixelHeight),
            (px - r.x) * us, (py - r.y) * vs, (px + pw - r.x) * us, (py + ph - r.y) * vs);
        layer.add_child(node);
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

    /**
     * Whether this frame redraws the whole glass. When it does not, the rest
     * of the copied screen still holds the previous frame (with this glass on
     * it), so one full redraw of the glass is asked for. The redraw area can
     * be in stage (logical) coordinates or in the monitor's buffer pixels
     * (with scaling): the glass counts as whole if either says so.
     * (Only region operations are used: region getters that return
     * rectangles are not safe to call from GJS.)
     */
    _wholeRedraw(paintContext, layout, viewScale, x1, y1, x2, y2) {
        const clip = paintContext.get_redraw_clip();
        if (!clip)
            return true;
        // Rounded inwards: with a fractional scale (125 %, 133 %…) the box
        // in buffer pixels maps to fractions of logical pixels, and rounding
        // outwards made it a pixel larger than any redraw (so the glass was
        // never "whole", read old pixels and asked for a redraw every frame).
        const lx1 = Math.ceil(x1 / viewScale + layout.x - 0.01);
        const ly1 = Math.ceil(y1 / viewScale + layout.y - 0.01);
        const lx2 = Math.floor(x2 / viewScale + layout.x + 0.01);
        const ly2 = Math.floor(y2 / viewScale + layout.y + 0.01);
        const logical = new Mtk.Rectangle({
            x: lx1, y: ly1, width: Math.max(1, lx2 - lx1), height: Math.max(1, ly2 - ly1),
        });
        const buffer = new Mtk.Rectangle({x: x1, y: y1, width: x2 - x1, height: y2 - y1});
        return [logical, buffer].some(rect => clip.contains_rectangle(rect) === Mtk.RegionOverlap.IN);
    }

    // Redraw only the glass itself, not the shadow area around it.
    _repaintWholeSoon(actor) {
        if (this._laterId)
            return;
        this._laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._laterId = 0;
            const allocation = actor.get_allocation_box();
            actor.queue_redraw_with_clip(new Mtk.Rectangle({
                x: 0, y: 0,
                width: Math.ceil(allocation.get_width()), height: Math.ceil(allocation.get_height()),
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
        this._blurred = null;
        this._blurredKey = '';
        this._frozen = false;
        this._frozenStage = null;
        this._borrowPipe = null;
        this._region = null;
        this._lastBox = null;
        this._keptPart = null;
    }

    destroyGlass() {
        this._registry.removeListener(this._onBackdropChanged);
        this._release();
        this.get_actor()?.remove_effect(this);
    }
});
