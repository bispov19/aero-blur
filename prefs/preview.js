// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/preview.js — live previews of the glass in the preferences window.
//
// With GTK's own renderer, two widgets draw small scenes with the user's
// wallpaper and an app window:
//   - GlassPreview: one element of the Shell (a bar, a popup, a card, a pill,
//     a dock or a whole screen) made of glass;
//   - DesktopPreview: a whole desktop (top bar, dock, popup, notification, or
//     the Overview), each part with its own style, one part highlighted.
// It is an approximation of what the Shell draws (the Shell uses its own
// shaders), close enough to see what a style or setting does before using it:
//   - static mode: the glass shows the blurred wallpaper only;
//   - dynamic mode: the window behind is blurred into the glass too;
//   - brightness, contrast, saturation, tint (with its blend), noise,
//     pixelation, opacity, corners, border, shadow and liquid glass.
//
// The wallpaper is read once (asynchronously) and shared by every preview.

import Gdk from 'gi://Gdk';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Gsk from 'gi://Gsk';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

import {effectOrder, parseColor} from '../lib/style.js';

const rgba = (r, g, b, a = 1) => new Gdk.RGBA({red: r, green: g, blue: b, alpha: a});
const rect = (x, y, w, h) => new Graphene.Rect({
    origin: new Graphene.Point({x, y}),
    size: new Graphene.Size({width: Math.max(0, w), height: Math.max(0, h)}),
});

function rounded(bounds, radii) {
    const size = r => new Graphene.Size({width: r, height: r});
    const max = Math.min(bounds.size.width, bounds.size.height) / 2;
    const [tl, tr, br, bl] = radii.map(r => Math.min(Math.max(0, r), max));
    const shape = new Gsk.RoundedRect();
    shape.init(bounds, size(tl), size(tr), size(br), size(bl));
    return shape;
}

/** The wallpaper (and small copies of it for pixelation), shared. */
class WallpaperSource {
    constructor() {
        this.texture = null;
        this._pixbuf = null;
        this._small = new Map();
        this._waiting = new Set();
        this._load();
    }

    _uri() {
        try {
            const settings = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
            const dark = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'})
                .get_string('color-scheme') === 'prefer-dark';
            return settings.get_string(dark ? 'picture-uri-dark' : 'picture-uri') ||
                settings.get_string('picture-uri');
        } catch {
            return '';
        }
    }

    _load() {
        const uri = this._uri();
        if (!uri)
            return;
        const file = Gio.File.new_for_uri(uri);
        file.read_async(GLib.PRIORITY_LOW, null, (_file, readResult) => {
            try {
                const stream = file.read_finish(readResult);
                GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, 1280, 1280, true, null,
                    (_source, result) => {
                        try {
                            this._pixbuf = GdkPixbuf.Pixbuf.new_from_stream_finish(result);
                            this.texture = Gdk.Texture.new_for_pixbuf(this._pixbuf);
                            for (const callback of this._waiting)
                                callback();
                        } catch {
                            // An image format GdkPixbuf cannot read: the
                            // preview keeps its painted background.
                        }
                    });
            } catch {
            }
        });
    }

    onReady(callback) {
        this._waiting.add(callback);
        return () => this._waiting.delete(callback);
    }

    /** The wallpaper made small, to be drawn without smoothing (pixelation). */
    small(pixelSize, width) {
        if (!this._pixbuf || pixelSize < 2)
            return null;
        const columns = Math.max(4, Math.round(width / pixelSize));
        if (!this._small.has(columns)) {
            const rows = Math.max(3, Math.round(columns * this._pixbuf.height / this._pixbuf.width));
            const pixbuf = this._pixbuf.scale_simple(columns, rows, GdkPixbuf.InterpType.BILINEAR);
            this._small.set(columns, Gdk.Texture.new_for_pixbuf(pixbuf));
        }
        return this._small.get(columns);
    }
}

let wallpaper = null;
const getWallpaper = () => (wallpaper ??= new WallpaperSource());

// The grain, made once per strength (the strength is baked into the alpha,
// premultiplied, so nothing else has to fade it).
const noises = new Map();
function getNoise(strength) {
    const level = Math.max(1, Math.min(50, Math.round(strength * 100)));
    if (noises.has(level))
        return noises.get(level);
    const size = 96;
    const data = new Uint8Array(size * size * 4);
    let seed = 0x5eed;
    for (let i = 0; i < data.length; i += 4) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        const alpha = Math.round(((seed >> 8) & 0xff) * level / 100 * 0.6);
        const value = seed % 2 ? alpha : 0;
        data[i] = data[i + 1] = data[i + 2] = value;
        data[i + 3] = alpha;
    }
    const texture = Gdk.MemoryTexture.new(size, size, Gdk.MemoryFormat.R8G8B8A8_PREMULTIPLIED,
        new GLib.Bytes(data), size * 4);
    noises.set(level, texture);
    return texture;
}

/** 4x4 color matrix (rows of out = A · in) for brightness/contrast/saturation. */
function colorMatrix(style) {
    let m = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    let offset = [0, 0, 0];
    const apply = (a, o) => {
        // new = a · (m · c + offset) + o
        const nm = a.map(row => [0, 1, 2].map(j => row[0] * m[0][j] + row[1] * m[1][j] + row[2] * m[2][j]));
        const no = a.map((row, i) => row[0] * offset[0] + row[1] * offset[1] + row[2] * offset[2] + o[i]);
        m = nm;
        offset = no;
    };
    const lr = 0.2126, lg = 0.7152, lb = 0.0722;
    for (const step of effectOrder(style['effect-order'])) {
        if (step === 'brightness') {
            const b = style.brightness;
            apply([[b, 0, 0], [0, b, 0], [0, 0, b]], [0, 0, 0]);
        } else if (step === 'contrast') {
            const c = style.contrast ?? 1;
            apply([[c, 0, 0], [0, c, 0], [0, 0, c]], [0.5 - 0.5 * c, 0.5 - 0.5 * c, 0.5 - 0.5 * c]);
        } else if (step === 'saturation') {
            const s = style.saturation ?? 1;
            const k = 1 - s;
            apply([
                [lr * k + s, lg * k, lb * k],
                [lr * k, lg * k + s, lb * k],
                [lr * k, lg * k, lb * k + s],
            ], [0, 0, 0]);
        }
    }
    // Graphene transforms row vectors (v · M), so M holds A transposed.
    const matrix = new Graphene.Matrix();
    matrix.init_from_float([
        m[0][0], m[1][0], m[2][0], 0,
        m[0][1], m[1][1], m[2][1], 0,
        m[0][2], m[1][2], m[2][2], 0,
        0, 0, 0, 1,
    ]);
    const vector = new Graphene.Vec4();
    vector.init(offset[0], offset[1], offset[2], 0);
    return [matrix, vector];
}

const BLENDS = {
    'normal': Gsk.BlendMode.DEFAULT,
    'multiply': Gsk.BlendMode.MULTIPLY,
    'screen': Gsk.BlendMode.SCREEN,
    'overlay': Gsk.BlendMode.OVERLAY,
    'soft-light': Gsk.BlendMode.SOFT_LIGHT,
};


// ---------------------------------------------------------------------------
// Drawing, shared by both previews.

function drawWallpaper(snapshot, w, h) {
    const texture = getWallpaper().texture;
    if (!texture) {
        snapshot.append_linear_gradient(rect(0, 0, w, h),
            new Graphene.Point({x: 0, y: 0}), new Graphene.Point({x: w, y: h}),
            [new Gsk.ColorStop({offset: 0, color: rgba(0.35, 0.16, 0.45)}),
                new Gsk.ColorStop({offset: 0.5, color: rgba(0.86, 0.29, 0.36)}),
                new Gsk.ColorStop({offset: 1, color: rgba(0.98, 0.62, 0.28)})]);
        return;
    }
    // Cover the area, like the desktop does.
    const scale = Math.max(w / texture.get_width(), h / texture.get_height());
    const tw = texture.get_width() * scale;
    const th = texture.get_height() * scale;
    snapshot.append_texture(texture, rect((w - tw) / 2, (h - th) / 2, tw, th));
}

function drawWindow(snapshot, area) {
    const shape = rounded(area, [10, 10, 10, 10]);
    snapshot.append_outset_shadow(shape, rgba(0, 0, 0, 0.35), 0, 6, 0, 18);
    snapshot.push_rounded_clip(shape);
    snapshot.append_linear_gradient(area,
        new Graphene.Point({x: area.origin.x, y: area.origin.y}),
        new Graphene.Point({x: area.origin.x + area.size.width, y: area.origin.y + area.size.height}),
        [new Gsk.ColorStop({offset: 0, color: rgba(1, 0.37, 0.43)}),
            new Gsk.ColorStop({offset: 0.4, color: rgba(1, 0.76, 0.44)}),
            new Gsk.ColorStop({offset: 0.7, color: rgba(0.28, 0.81, 0.45)}),
            new Gsk.ColorStop({offset: 1, color: rgba(0.18, 0.5, 0.93)})]);
    snapshot.append_color(rgba(0.12, 0.12, 0.14), rect(area.origin.x, area.origin.y, area.size.width, 18));
    snapshot.pop();
}

// What is behind the glass (wallpaper, and the window in dynamic mode).
function drawBehind(snapshot, scene, mode) {
    drawWallpaper(snapshot, scene.w, scene.h);
    if (mode === 'dynamic' && scene.window)
        drawWindow(snapshot, scene.window);
}

/**
 * One piece of glass.
 *
 * @param {Gtk.Snapshot} snapshot
 * @param {object} scene - {w, h, window}
 * @param {Graphene.Rect} glass - where
 * @param {object} style - a resolved style
 * @param {object} options - {mode, radius, corners}
 */
function drawGlass(snapshot, scene, glass, style, options) {
    const s = style;
    const radius = options.radius ?? 0;
    const radii = (options.corners ?? [1, 1, 1, 1]).map(c => c * radius);
    const shape = rounded(glass, radii);
    const liquid = Boolean(s['liquid-glass']);

    if (s.shadow) {
        snapshot.append_outset_shadow(shape, rgba(0, 0, 0, parseColor(s['shadow-color']).a),
            0, s['shadow-offset-y'] * 0.3, s['shadow-spread'] * 0.3, s['shadow-softness'] * 0.25);
    }

    // The body: what is behind, blurred (magnified a little by a liquid
    // lens), the color effects, the tint blended over it, then the grain.
    const tint = parseColor(s['tint-color']);
    snapshot.push_rounded_clip(shape);
    snapshot.push_opacity(s.opacity);
    snapshot.push_blend(BLENDS[s['tint-blend']] ?? Gsk.BlendMode.DEFAULT);
    const [matrix, offset] = colorMatrix(s);
    snapshot.push_color_matrix(matrix, offset);
    const pixel = s.pixelate ?? 0;
    const small = pixel >= 2 ? getWallpaper().small(pixel, scene.w) : null;
    if (small) {
        const scale = Math.max(scene.w / small.get_width(), scene.h / small.get_height());
        snapshot.append_scaled_texture(small, Gsk.ScalingFilter.NEAREST,
            rect(0, 0, small.get_width() * scale, small.get_height() * scale));
    } else {
        snapshot.save();
        if (liquid) {
            const zoom = 1 + (s['liquid-thickness'] ?? 0.08) * 0.8 + s['liquid-intensity'] * 0.04;
            const cx = glass.origin.x + glass.size.width / 2;
            const cy = glass.origin.y + glass.size.height / 2;
            snapshot.translate(new Graphene.Point({x: cx, y: cy}));
            snapshot.scale(zoom, zoom);
            snapshot.translate(new Graphene.Point({x: -cx, y: -cy}));
        }
        snapshot.push_blur(Math.max(0, s['blur-radius']) * 0.6);
        drawBehind(snapshot, scene, options.mode);
        snapshot.pop();
        snapshot.restore();
    }
    snapshot.pop();
    snapshot.pop();
    snapshot.append_color(rgba(tint.r / 255, tint.g / 255, tint.b / 255, s['tint-opacity']), glass);
    snapshot.pop();

    // The reading veil on popups (the Shell also thickens it by itself over
    // bright backgrounds).
    if (options.veilOn && (s.veil ?? 0) > 0) {
        const veil = options.dark === false ? rgba(1, 1, 1, s.veil) : rgba(30 / 255, 30 / 255, 33 / 255, s.veil);
        snapshot.append_color(veil, glass);
    }

    if (s.noise > 0.005) {
        snapshot.push_repeat(glass, null);
        snapshot.append_texture(getNoise(s.noise), rect(glass.origin.x, glass.origin.y, 96, 96));
        snapshot.pop();
    }
    snapshot.pop();

    if (liquid)
        drawLiquidLight(snapshot, glass, shape, s);

    if (s.border) {
        const border = parseColor(s['border-color']);
        const color = rgba(border.r / 255, border.g / 255, border.b / 255, border.a);
        snapshot.append_border(shape, [1, 1, 1, 1], [color, color, color, color]);
    }
    snapshot.pop();
}

// Light on liquid glass: a bright rim toward the light, a soft dark line on
// the far side, a rainbow fringe, a sheen across the body and a highlight.
function drawLiquidLight(snapshot, glass, shape, s) {
    const angle = (s['liquid-glare-angle'] ?? -60) * Math.PI / 180;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const bezel = Math.max(4, (s['liquid-bezel'] ?? 24) * 0.35);
    const glare = s['liquid-intensity'] * (s['liquid-glare'] ?? 0.6);
    const width = s['liquid-glare-width'] ?? 1;

    snapshot.append_inset_shadow(shape, rgba(1, 1, 1, Math.min(1, 0.75 * glare)),
        dx * 2.5 * width, dy * 2.5 * width, 0, bezel * width);
    if (s['liquid-two-sided'])
        snapshot.append_inset_shadow(shape, rgba(1, 1, 1, 0.4 * glare), -dx * 2, -dy * 2, 0, bezel * 0.7);
    else
        snapshot.append_inset_shadow(shape, rgba(0, 0, 0, 0.35 * (s['liquid-edge-shadow'] ?? 0.2)), -dx * 2, -dy * 2, 0, bezel * 0.6);

    const dispersion = s['liquid-dispersion'] ?? 0;
    if (dispersion > 0) {
        snapshot.append_inset_shadow(shape, rgba(1, 0.2, 0.3, 0.35 * dispersion), 1.5, 0, 0, 3);
        snapshot.append_inset_shadow(shape, rgba(0.2, 0.5, 1, 0.35 * dispersion), -1.5, 0, 0, 3);
    }

    const glow = s['liquid-edge-glow'] ?? 0;
    if (glow > 0)
        snapshot.append_inset_shadow(shape, rgba(1, 0.85, 0.6, 0.25 * glow), 0, 0, 1, bezel * 0.5);

    snapshot.push_rounded_clip(shape);
    const sheen = s['liquid-sheen'] ?? 0;
    if (sheen > 0) {
        const from = new Graphene.Point({
            x: glass.origin.x + glass.size.width * (0.5 + 0.5 * dx),
            y: glass.origin.y + glass.size.height * (0.5 + 0.5 * dy),
        });
        const to = new Graphene.Point({
            x: glass.origin.x + glass.size.width * (0.5 - 0.5 * dx),
            y: glass.origin.y + glass.size.height * (0.5 - 0.5 * dy),
        });
        snapshot.append_linear_gradient(glass, to, from, [
            new Gsk.ColorStop({offset: 0, color: rgba(1, 1, 1, 0.45 * sheen)}),
            new Gsk.ColorStop({offset: 0.6, color: rgba(1, 1, 1, 0)}),
        ]);
    }
    const specular = s['liquid-specular'] ?? 0;
    if (specular > 0) {
        const band = rect(glass.origin.x + glass.size.width * 0.12, glass.origin.y + 2,
            glass.size.width * 0.76, Math.max(3, Math.min(10, glass.size.height * 0.08)));
        snapshot.push_blur(2);
        snapshot.append_color(rgba(1, 1, 1, 0.5 * specular), band);
        snapshot.pop();
    }
    snapshot.pop();
}

function textColor(dark) {
    return dark ? rgba(1, 1, 1, 0.95) : rgba(0.1, 0.1, 0.12, 0.95);
}

function drawLabel(widget, snapshot, text, x, y, font, color, center = false) {
    const pango = widget.create_pango_layout(text);
    pango.set_font_description(Pango.FontDescription.from_string(font));
    const [, logical] = pango.get_pixel_extents();
    snapshot.save();
    snapshot.translate(new Graphene.Point({x: center ? x - logical.width / 2 : x, y: y - logical.height / 2}));
    snapshot.append_layout(pango, color);
    snapshot.restore();
}

// Sample content on each kind of glass, in the Shell's text color.
function drawContent(widget, snapshot, kind, g, dark) {
    const text = textColor(dark);
    const soft = dark ? rgba(1, 1, 1, 0.16) : rgba(0, 0, 0, 0.1);
    const cx = g.origin.x + g.size.width / 2;
    const cy = g.origin.y + g.size.height / 2;
    switch (kind) {
    case 'bar':
        drawLabel(widget, snapshot, '9:41', cx, cy, 'Sans Bold 10', text, true);
        for (let i = 0; i < 3; i++)
            snapshot.append_color(soft, rect(g.origin.x + g.size.width - 18 - i * 16, cy - 5, 10, 10));
        snapshot.append_color(soft, rect(g.origin.x + 10, cy - 5, 26, 10));
        break;
    case 'dock': {
        const icons = 6;
        const size = Math.min(34, g.size.height - 14);
        const gap = (g.size.width - icons * size) / (icons + 1);
        for (let i = 0; i < icons; i++) {
            const r = rect(g.origin.x + gap + i * (size + gap), cy - size / 2, size, size);
            snapshot.push_rounded_clip(rounded(r, [size * 0.26, size * 0.26, size * 0.26, size * 0.26]));
            snapshot.append_color(rgba(0.3 + i * 0.1, 0.5, 0.9 - i * 0.1), r);
            snapshot.pop();
        }
        break;
    }
    case 'pill':
        snapshot.append_color(soft, rect(g.origin.x + 40, cy - 3, g.size.width - 60, 6));
        snapshot.append_color(text, rect(g.origin.x + 40, cy - 3, (g.size.width - 60) * 0.6, 6));
        break;
    case 'card':
        drawLabel(widget, snapshot, 'Aero Blur', g.origin.x + 16, g.origin.y + 20, 'Sans Bold 10', text);
        snapshot.append_color(soft, rect(g.origin.x + 16, g.origin.y + 36, g.size.width * 0.6, 7));
        break;
    case 'screen':
        drawLabel(widget, snapshot, '9:41', cx, g.origin.y + g.size.height * 0.4, 'Sans Bold 30', text, true);
        break;
    default: {
        drawLabel(widget, snapshot, 'Aero Blur', g.origin.x + 16, g.origin.y + 22, 'Sans Bold 11', text);
        const width = (g.size.width - 44) / 2;
        const rows = Math.max(1, Math.min(3, Math.floor((g.size.height - 52) / 40)));
        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < 2; col++) {
                const r = rect(g.origin.x + 14 + col * (width + 16), g.origin.y + 44 + row * 38, width, 28);
                snapshot.push_rounded_clip(rounded(r, [14, 14, 14, 14]));
                snapshot.append_color(row === 0 && col === 0 ? rgba(0.21, 0.52, 0.89) : soft, r);
                snapshot.pop();
            }
        }
    }
    }
}

// Where one element's glass is, in a single-element preview.
function singleLayout(shape, w, h) {
    switch (shape) {
    case 'bar':
        return rect(0, 0, w, Math.min(34, h * 0.17));
    case 'dock':
        return rect(w * 0.26, h - 64, w * 0.48, 52);
    case 'pill':
        return rect(w * 0.32, h - 78, w * 0.36, 48);
    case 'card':
        return rect(w * 0.27, h * 0.1, w * 0.46, 66);
    case 'screen':
        return rect(0, 0, w, h);
    default:
        return rect(w * 0.44, h * 0.08, w * 0.5, h * 0.84);
    }
}

export const GlassPreview = GObject.registerClass(
class AeroBlurGlassPreview extends Gtk.Widget {
    /**
     * @param {object} params
     * @param {string} [params.shape] - bar, popup, card, pill, dock or screen
     * @param {number} [params.height]
     */
    _init({shape = 'popup', height = 200, ...params} = {}) {
        super._init({
            height_request: height,
            hexpand: true,
            overflow: Gtk.Overflow.HIDDEN,
            css_classes: ['aero-preview'],
            ...params,
        });
        this._shape = shape;
        this._style = null;
        this._options = {mode: 'static', radius: 24, corners: [1, 1, 1, 1], fade: 'off'};
        this._dark = true;
        this._stopWaiting = getWallpaper().onReady(() => this.queue_draw());
        this.connect('destroy', () => this._stopWaiting());
    }

    /** @param {object} style - a resolved style; @param {object} options */
    update(style, options = {}) {
        this._style = style;
        this._options = {...this._options, ...options};
        this.queue_draw();
    }

    set shape(shape) {
        this._shape = shape;
        this.queue_draw();
    }

    set dark(dark) {
        this._dark = dark;
        this.queue_draw();
    }

    vfunc_snapshot(snapshot) {
        const w = this.get_width();
        const h = this.get_height();
        if (w < 2 || h < 2 || !this._style)
            return;
        const scene = {w, h, window: rect(w * 0.08, h * 0.2, w * 0.5, h * 0.68)};
        const glass = singleLayout(this._shape, w, h);
        snapshot.push_rounded_clip(rounded(rect(0, 0, w, h), [12, 12, 12, 12]));
        drawWallpaper(snapshot, w, h);
        drawWindow(snapshot, scene.window);
        drawGlass(snapshot, scene, glass, this._style, {
            ...this._options,
            veilOn: ['popup', 'card', 'pill'].includes(this._shape),
            dark: this._dark,
        });
        drawContent(this, snapshot, this._shape, glass, this._dark);
        snapshot.pop();
    }
});

/**
 * A whole desktop: top bar, dock, a popup and a notification over an app
 * window, each with its own style; or the Overview. One target is outlined.
 */
export const DesktopPreview = GObject.registerClass(
class AeroBlurDesktopPreview extends Gtk.Widget {
    _init({height = 300, ...params} = {}) {
        super._init({
            height_request: height,
            hexpand: true,
            overflow: Gtk.Overflow.HIDDEN,
            css_classes: ['aero-preview'],
            ...params,
        });
        this._parts = {};
        this._selected = 'popups';
        this._dark = true;
        this._stopWaiting = getWallpaper().onReady(() => this.queue_draw());
        this.connect('destroy', () => this._stopWaiting());
    }

    /**
     * @param {string} target - bars, dock, popups or screens
     * @param {object} style
     * @param {object} options
     */
    setPart(target, style, options) {
        this._parts[target] = {style, options};
        this.queue_draw();
    }

    set selected(target) {
        this._selected = target;
        this.queue_draw();
    }

    set dark(dark) {
        this._dark = dark;
        this.queue_draw();
    }

    // Outlines the part that the chosen style will go to.
    _outline(snapshot, glass, radius) {
        const color = rgba(0.21, 0.52, 0.89, 0.95);
        const out = rect(glass.origin.x - 4, glass.origin.y - 4, glass.size.width + 8, glass.size.height + 8);
        snapshot.append_border(rounded(out, [radius + 4, radius + 4, radius + 4, radius + 4]),
            [2.5, 2.5, 2.5, 2.5], [color, color, color, color]);
    }

    vfunc_snapshot(snapshot) {
        const w = this.get_width();
        const h = this.get_height();
        if (w < 2 || h < 2)
            return;
        const window = rect(w * 0.12, h * 0.2, w * 0.46, h * 0.55);
        const scene = {w, h, window};
        snapshot.push_rounded_clip(rounded(rect(0, 0, w, h), [14, 14, 14, 14]));
        drawWallpaper(snapshot, w, h);

        const all = this._selected === 'all';
        if (this._selected === 'screens') {
            // The Overview: the whole screen is glass, with workspaces on it.
            const part = this._parts.screens;
            const screen = rect(0, 0, w, h);
            if (part)
                drawGlass(snapshot, {...scene, window: null}, screen, part.style, {...part.options, radius: 0});
            const ws = rect(w * 0.18, h * 0.16, w * 0.64, h * 0.56);
            snapshot.push_rounded_clip(rounded(ws, [12, 12, 12, 12]));
            drawWallpaper(snapshot, w, h);
            drawWindow(snapshot, rect(ws.origin.x + ws.size.width * 0.1, ws.origin.y + ws.size.height * 0.15,
                ws.size.width * 0.55, ws.size.height * 0.6));
            snapshot.pop();
            if (this._parts.dock) {
                const dock = rect(w * 0.3, h - 58, w * 0.4, 46);
                drawGlass(snapshot, scene, dock, this._parts.dock.style, this._parts.dock.options);
                drawContent(this, snapshot, 'dock', dock, this._dark);
            }
            this._outline(snapshot, rect(6, 6, w - 12, h - 12), 10);
            snapshot.pop();
            return;
        }

        drawWindow(snapshot, window);
        const parts = [
            ['bars', 'bar', rect(0, 0, w, 26)],
            ['dock', 'dock', rect(w * 0.27, h - 60, w * 0.46, 48)],
            ['popups', 'card', rect(w * 0.33, 40, w * 0.3, 54)],
            ['popups', 'popup', rect(w * 0.64, 34, w * 0.33, h * 0.56)],
        ];
        for (const [target, kind, glass] of parts) {
            const part = this._parts[target];
            if (!part)
                continue;
            const options = {...part.options, veilOn: target === 'popups', dark: this._dark};
            if (kind === 'card')
                options.radius = Math.min(options.radius ?? 16, 16);
            drawGlass(snapshot, scene, glass, part.style, options);
            drawContent(this, snapshot, kind, glass, this._dark);
            if (all || target === this._selected)
                this._outline(snapshot, glass, kind === 'bar' ? 0 : options.radius ?? 0);
        }
        snapshot.pop();
    }
});
