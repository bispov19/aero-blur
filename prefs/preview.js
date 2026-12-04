// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/preview.js — live previews of the glass in the preferences window.
//
// GlassPreview draws, with GTK's own renderer, a small scene: the user's
// wallpaper, an app window, and an element of the Shell (a bar, a popup, a
// card, a pill, a dock or a whole screen) made of glass with the current
// style. It is an approximation of what the Shell draws (the Shell uses its
// own shaders), close enough to see what a setting does before using it:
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

let noise = null;
function getNoise() {
    if (noise)
        return noise;
    const size = 96;
    const data = new Uint8Array(size * size * 4);
    let seed = 0x5eed;
    for (let i = 0; i < data.length; i += 4) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        const v = seed % 2 ? 255 : 0;
        data[i] = data[i + 1] = data[i + 2] = v;
        data[i + 3] = ((seed >> 8) & 0xff) >> 2;
    }
    noise = Gdk.MemoryTexture.new(size, size, Gdk.MemoryFormat.R8G8B8A8,
        new GLib.Bytes(data), size * 4);
    return noise;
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

    // Where the glass and the window are, for each kind of element.
    _layout(w, h) {
        const window = rect(w * 0.08, h * 0.2, w * 0.5, h * 0.68);
        switch (this._shape) {
        case 'bar':
            return {glass: rect(0, 0, w, Math.min(34, h * 0.17)), window, label: '9:41'};
        case 'dock':
            return {glass: rect(w * 0.26, h - 64, w * 0.48, 52), window, icons: 6};
        case 'pill':
            return {glass: rect(w * 0.32, h - 78, w * 0.36, 48), window, label: '▮▮▮▮▮▮▯▯'};
        case 'card':
            return {glass: rect(w * 0.27, h * 0.1, w * 0.46, 66), window, label: 'Aero Blur'};
        case 'screen':
            return {glass: rect(0, 0, w, h), window, label: '9:41', big: true};
        default:
            return {glass: rect(w * 0.44, h * 0.08, w * 0.5, h * 0.84), window, label: 'Aero Blur', toggles: true};
        }
    }

    _drawWallpaper(snapshot, w, h) {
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

    _drawWindow(snapshot, area) {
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
        snapshot.append_color(rgba(0.12, 0.12, 0.14), rect(area.origin.x, area.origin.y, area.size.width, 22));
        snapshot.pop();
    }

    vfunc_snapshot(snapshot) {
        const w = this.get_width();
        const h = this.get_height();
        if (w < 2 || h < 2 || !this._style)
            return;
        const s = this._style;
        const o = this._options;
        const layout = this._layout(w, h);
        const glass = layout.glass;
        const radius = o.radius ?? 0;
        const radii = (o.corners ?? [1, 1, 1, 1]).map(c => c * radius);
        const shape = rounded(glass, radii);

        snapshot.push_rounded_clip(rounded(rect(0, 0, w, h), [12, 12, 12, 12]));
        this._drawWallpaper(snapshot, w, h);
        this._drawWindow(snapshot, layout.window);

        if (s.shadow) {
            snapshot.append_outset_shadow(shape, rgba(0, 0, 0, parseColor(s['shadow-color']).a),
                0, s['shadow-offset-y'] * 0.3, s['shadow-spread'] * 0.3, s['shadow-softness'] * 0.25);
        }

        // The glass: what is behind it, blurred, then the color effects, then
        // the tint blended over it, then the grain.
        const tint = parseColor(s['tint-color']);
        snapshot.push_rounded_clip(shape);
        snapshot.push_opacity(s.opacity);
        snapshot.push_blend(BLENDS[s['tint-blend']] ?? Gsk.BlendMode.DEFAULT);
        const [matrix, offset] = colorMatrix(s);
        snapshot.push_color_matrix(matrix, offset);
        const pixel = s.pixelate ?? 0;
        const small = pixel >= 2 ? getWallpaper().small(pixel, w) : null;
        if (small) {
            const scale = Math.max(w / small.get_width(), h / small.get_height());
            snapshot.append_scaled_texture(small, Gsk.ScalingFilter.NEAREST,
                rect(0, 0, small.get_width() * scale, small.get_height() * scale));
        } else {
            snapshot.push_blur(Math.max(0, s['blur-radius']) * 0.6);
            this._drawWallpaper(snapshot, w, h);
            if (o.mode === 'dynamic')
                this._drawWindow(snapshot, layout.window);
            snapshot.pop();
        }
        snapshot.pop();
        snapshot.pop();
        snapshot.append_color(rgba(tint.r / 255, tint.g / 255, tint.b / 255, s['tint-opacity']), glass);
        snapshot.pop();

        if (s.noise > 0) {
            snapshot.push_opacity(Math.min(1, s.noise * 1.2));
            snapshot.push_repeat(glass, null);
            snapshot.append_texture(getNoise(), rect(glass.origin.x, glass.origin.y, 96, 96));
            snapshot.pop();
            snapshot.pop();
        }
        snapshot.pop();

        if (s['liquid-glass']) {
            const strength = s['liquid-intensity'] * (s['liquid-glare'] ?? 0.6);
            snapshot.append_inset_shadow(shape, rgba(1, 1, 1, 0.55 * strength),
                -1.5, -2, 0, (s['liquid-bezel'] ?? 24) * 0.25);
            snapshot.append_inset_shadow(shape, rgba(1, 1, 1, 0.35 * (s['liquid-specular'] ?? 0.5)),
                0, 0, 0.5, 2);
        }

        if (s.border) {
            const border = parseColor(s['border-color']);
            const color = rgba(border.r / 255, border.g / 255, border.b / 255, border.a);
            snapshot.append_border(shape, [1, 1, 1, 1], [color, color, color, color]);
        }

        snapshot.pop();
        this._drawContent(snapshot, layout);
        snapshot.pop();
    }

    // Sample content on the glass (text and controls), in the Shell's text
    // color for the chosen style, to judge readability.
    _drawContent(snapshot, layout) {
        const g = layout.glass;
        const text = this._dark ? rgba(1, 1, 1, 0.95) : rgba(0.1, 0.1, 0.12, 0.95);
        const soft = this._dark ? rgba(1, 1, 1, 0.16) : rgba(0, 0, 0, 0.1);
        if (layout.label) {
            const pango = this.create_pango_layout(layout.label);
            const font = layout.big ? 'Sans Bold 30' : 'Sans Bold 11';
            pango.set_font_description(Pango.FontDescription.from_string(font));
            const [, logical] = pango.get_pixel_extents();
            const x = this._shape === 'bar' ? g.origin.x + g.size.width / 2 - logical.width / 2
                : g.origin.x + (layout.toggles ? 18 : g.size.width / 2 - logical.width / 2);
            const y = this._shape === 'bar' ? g.origin.y + (g.size.height - logical.height) / 2
                : layout.big ? g.origin.y + g.size.height * 0.35 : g.origin.y + (layout.toggles ? 16 : (g.size.height - logical.height) / 2);
            snapshot.save();
            snapshot.translate(new Graphene.Point({x, y}));
            snapshot.append_layout(pango, text);
            snapshot.restore();
        }
        if (layout.toggles) {
            const width = (g.size.width - 48) / 2;
            for (let row = 0; row < 3; row++) {
                for (let col = 0; col < 2; col++) {
                    const r = rect(g.origin.x + 16 + col * (width + 16), g.origin.y + 50 + row * 42, width, 32);
                    snapshot.append_color(row === 0 && col === 0 ? rgba(0.21, 0.52, 0.89) : soft, r);
                }
            }
        }
        if (layout.icons) {
            const size = 34;
            const gap = (g.size.width - layout.icons * size) / (layout.icons + 1);
            for (let i = 0; i < layout.icons; i++) {
                const r = rect(g.origin.x + gap + i * (size + gap), g.origin.y + 9, size, size);
                snapshot.push_rounded_clip(rounded(r, [9, 9, 9, 9]));
                snapshot.append_color(rgba(0.3 + i * 0.1, 0.5, 0.9 - i * 0.1), r);
                snapshot.pop();
            }
        }
    }
});
