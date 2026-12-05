// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/render/backdrops.js — the static, cached sources of the glass.
//
// WallpaperBackdrop: a copy of one monitor's wallpaper, blurred once with
// Aero Blur's own blur (cachedBlur.js) and kept in a texture; it is only
// blurred again when the wallpaper, the monitor or the radius changes. One
// backdrop per (monitor, blur radius) is shared by every element that uses
// it, so ten glass elements with the same style cost one blur.
//
// ImageBackdrop: the user's own picture, made to cover the element, stretched
// or tiled, with the same cached blur.
//
// (GNOME Shell's own Shell.BlurEffect is not used: drawn through a paint node
// outside the stage, as here, it leaves the picture sharp on GNOME 51.)
//
// The backdrops live in a hidden holder (opacity 0, so the stage never paints
// them). Each glass draws its piece of a backdrop itself (see glassEffect.js),
// which is cheap: the blurred texture is only sampled.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import St from 'gi://St';

import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {CachedBlur} from './cachedBlur.js';
import {DamageTracker} from './damage.js';

class WallpaperBackdrop {
    constructor(holder, monitorIndex, radius, onChanged) {
        const monitor = Main.layoutManager.monitors[monitorIndex];
        this.users = 0;

        // The wallpaper itself. It is painted through a clone below: Mutter
        // treats clone painting as "not on screen" and skips the on-screen
        // culling of the background, which is right for an offscreen copy.
        this._source = new Clutter.Actor({
            name: 'aero-blur-backdrop-source',
            width: monitor.width,
            height: monitor.height,
        });
        holder.add_child(this._source);

        this.actor = new Clutter.Clone({
            name: 'aero-blur-backdrop',
            source: this._source,
            x: monitor.x,
            y: monitor.y,
            width: monitor.width,
            height: monitor.height,
        });
        holder.add_child(this.actor);
        this._monitor = {x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height};
        this._scale = Math.max(1, global.display.get_monitor_scale(monitorIndex) || 1);
        this._radius = radius;
        this._blur = new CachedBlur();
        const changed = () => {
            this._blur?.invalidate();
            onChanged();
        };

        this._manager = new Background.BackgroundManager({
            container: this._source,
            monitorIndex,
            controlPosition: false,
            vignette: false,
        });
        // A new wallpaper fades in over the old one; redraw the glass when it
        // is swapped and once more when the old one is gone.
        this._manager.connect('changed', () => {
            changed();
            for (const child of this._source.get_children()) {
                if (child !== this._manager.backgroundActor)
                    child.connectObject('destroy', () => changed(), this);
            }
        });
        this._manager.connect('loaded', () => changed());

        // At Shell shutdown the stage destroys these actors before disable().
        this._gone = false;
        this.actor.connect('destroy', () => {
            this._gone = true;
        });
    }

    /** Draws the blurred wallpaper (stage coordinates). */
    draw(parent) {
        this._blur.draw(parent, this.actor, this._monitor, this._scale, this._radius);
    }

    /** Laid out at least once (never draw an actor before that). */
    get ready() {
        return !this._gone && this.actor.has_allocation() && this._source.has_allocation() &&
            this._source.get_children().every(child => child.has_allocation());
    }

    destroy() {
        if (this._gone) {
            // Only let go of the shared wallpaper source; the actors are gone.
            this._manager.backgroundActor = null;
            this._manager._newBackgroundActor = null;
        }
        this._manager.destroy();
        this._manager = null;
        this._blur.destroy();
        this._blur = null;
        if (!this._gone) {
            this.actor.destroy();
            this._source.destroy();
        }
        this.actor = null;
        this._source = null;
    }
}

/** Loads pictures once (asynchronously) and shares them by path. */
class ImageCache {
    constructor() {
        this._entries = new Map();
    }

    /**
     * @param {string} path
     * @param {function()} onReady
     * @returns {{content: ?St.ImageContent, width: number, height: number}}
     */
    get(path, onReady) {
        let entry = this._entries.get(path);
        if (!entry) {
            entry = {content: null, width: 0, height: 0, waiting: new Set(), failed: false};
            this._entries.set(path, entry);
            this._load(path, entry);
        }
        if (!entry.content && !entry.failed)
            entry.waiting.add(onReady);
        return entry;
    }

    _load(path, entry) {
        const file = Gio.File.new_for_path(path);
        file.read_async(0, null, (_file, readResult) => {
            try {
                const stream = file.read_finish(readResult);
                GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, 2048, 2048, true, null,
                    (_source, result) => {
                        try {
                            const pixbuf = GdkPixbuf.Pixbuf.new_from_stream_finish(result);
                            this._store(entry, pixbuf);
                        } catch (e) {
                            this._fail(path, entry, e);
                        }
                    });
            } catch (e) {
                this._fail(path, entry, e);
            }
        });
    }

    _store(entry, pixbuf) {
        if (!this._entries)
            return;
        const coglContext = global.stage.context.get_backend().get_cogl_context();
        const content = St.ImageContent.new_with_preferred_size(pixbuf.width, pixbuf.height);
        const format = pixbuf.has_alpha
            ? Cogl.PixelFormat.RGBA_8888 : Cogl.PixelFormat.RGB_888;
        content.set_bytes(coglContext, pixbuf.read_pixel_bytes(), format,
            pixbuf.width, pixbuf.height, pixbuf.rowstride);
        Object.assign(entry, {content, width: pixbuf.width, height: pixbuf.height});
        for (const callback of entry.waiting)
            callback();
        entry.waiting.clear();
    }

    _fail(path, entry, error) {
        entry.failed = true;
        entry.waiting.clear();
        console.warn(`Aero Blur: could not load the image ${path}: ${error.message}`);
    }

    destroy() {
        this._entries = null;
    }
}

const MAX_TILES = 64;

class ImageBackdrop {
    constructor(holder, cache, path, radius, mode, onChanged) {
        this.actor = new Clutter.Actor({name: 'aero-blur-image-backdrop', clip_to_allocation: true});
        this._radius = radius;
        this._blur = new CachedBlur();
        this._mode = mode;
        this._picture = new Clutter.Actor();
        this.actor.add_child(this._picture);
        holder.add_child(this.actor);
        this._width = 0;
        this._height = 0;
        this._entry = cache.get(path, () => {
            this._fit();
            this._blur?.invalidate();
            onChanged();
        });
        this._fit();
        this._gone = false;
        this.actor.connect('destroy', () => {
            this._gone = true;
        });
    }

    /** Fits the picture to the element: cover, stretch or tile. */
    setSize(width, height) {
        if (width === this._width && height === this._height)
            return;
        this._width = width;
        this._height = height;
        this.actor.set_size(width, height);
        this._fit();
        this._blur.invalidate();
    }

    /**
     * Draws the blurred picture over (0, 0, width, height).
     *
     * @param {Clutter.PaintNode} parent
     * @param {number} scale - buffer pixels per logical pixel
     * @param {number} opacity - 0 to 1
     */
    draw(parent, scale, opacity) {
        this._blur.draw(parent, this.actor, {x: 0, y: 0, width: this._width, height: this._height},
            scale, this._radius, opacity);
    }

    _fit() {
        const {content, width, height} = this._entry;
        if (!content || !this._width || !this._height)
            return;
        if (this._mode === 'tile') {
            this._picture.destroy_all_children();
            this._picture.set_content(null);
            this._picture.set_position(0, 0);
            this._picture.set_size(this._width, this._height);
            // St.ImageContent draws an image once, so tiles are actors.
            const cols = Math.ceil(this._width / width);
            const rows = Math.ceil(this._height / height);
            const scale = cols * rows > MAX_TILES ? Math.sqrt(cols * rows / MAX_TILES) : 1;
            for (let y = 0; y < this._height; y += height * scale) {
                for (let x = 0; x < this._width; x += width * scale) {
                    const tile = new Clutter.Actor({x, y, width: width * scale, height: height * scale});
                    tile.set_content(content);
                    this._picture.add_child(tile);
                }
            }
            return;
        }
        this._picture.set_content(content);
        if (this._mode === 'stretch') {
            this._picture.set_size(this._width, this._height);
            this._picture.set_position(0, 0);
            return;
        }
        const scale = Math.max(this._width / width, this._height / height);
        const w = width * scale;
        const h = height * scale;
        this._picture.set_size(w, h);
        this._picture.set_position((this._width - w) / 2, (this._height - h) / 2);
    }

    get loaded() {
        return Boolean(this._entry.content);
    }

    /** Loaded and laid out at its current size. */
    get ready() {
        if (this._gone || !this._entry.content || !this.actor.has_allocation() ||
            !this._picture.has_allocation() ||
            this._picture.get_children().some(tile => !tile.has_allocation()))
            return false;
        const box = this.actor.get_allocation_box();
        return Math.abs(box.get_width() - this._width) < 0.5 &&
            Math.abs(box.get_height() - this._height) < 0.5;
    }

    destroy() {
        this._blur.destroy();
        this._blur = null;
        if (!this._gone)
            this.actor.destroy();
        this.actor = null;
    }
}

/**
 * Owns every backdrop. Glass effects ask for one with acquire() and give it
 * back with release(); a backdrop nobody uses is destroyed.
 */
export class BackdropRegistry {
    constructor() {
        this._holder = new Clutter.Actor({name: 'aero-blur-backdrops', opacity: 0, reactive: false});
        Main.layoutManager.uiGroup.insert_child_at_index(this._holder, 0);
        this._holderGone = false;
        this._holder.connect('destroy', () => {
            this._holderGone = true;
        });
        this._wallpapers = new Map();
        this._images = new ImageCache();
        this._listeners = new Set();
        this.damage = new DamageTracker();

        Main.layoutManager.connectObject('monitors-changed', () => this._reset(), this);
        St.ThemeContext.get_for_stage(global.stage).connectObject(
            'notify::scale-factor', () => this._reset(), this);
    }

    /** @param {function()} listener - called when any backdrop changes */
    addListener(listener) {
        this._listeners.add(listener);
    }

    removeListener(listener) {
        this._listeners.delete(listener);
    }

    _notify() {
        this.damage.generation++;
        for (const listener of this._listeners)
            listener();
    }

    /**
     * @param {number} monitorIndex
     * @param {number} radius - blur radius in logical pixels
     * @returns {?object} a backdrop (call release() when done)
     */
    acquireWallpaper(monitorIndex, radius) {
        if (!Main.layoutManager.monitors[monitorIndex])
            return null;
        const key = `${monitorIndex}:${radius}`;
        let backdrop = this._wallpapers.get(key);
        if (!backdrop) {
            backdrop = new WallpaperBackdrop(this._holder, monitorIndex, radius, () => this._notify());
            backdrop.key = key;
            this._wallpapers.set(key, backdrop);
        }
        backdrop.users++;
        return backdrop;
    }

    releaseWallpaper(backdrop) {
        if (!backdrop || this._wallpapers.get(backdrop.key) !== backdrop)
            return;
        backdrop.users--;
        if (backdrop.users <= 0) {
            this._wallpapers.delete(backdrop.key);
            backdrop.destroy();
        }
    }

    /**
     * A picture backdrop belongs to one glass (it is sized to it).
     *
     * @param {string} path
     * @param {number} radius
     * @param {function()} onChanged
     * @returns {ImageBackdrop}
     */
    createImage(path, radius, mode, onChanged) {
        return new ImageBackdrop(this._holder, this._images, path, radius, mode, onChanged);
    }

    _reset() {
        // Glass effects find out on their next paint that their backdrop is
        // gone (its key no longer matches) and take a new one.
        for (const backdrop of this._wallpapers.values())
            backdrop.destroy();
        this._wallpapers.clear();
        this._notify();
    }

    owns(backdrop) {
        return backdrop && this._wallpapers.get(backdrop.key) === backdrop;
    }

    destroy() {
        Main.layoutManager.disconnectObject(this);
        St.ThemeContext.get_for_stage(global.stage).disconnectObject(this);
        for (const backdrop of this._wallpapers.values())
            backdrop.destroy();
        this._wallpapers.clear();
        this._images.destroy();
        this._listeners.clear();
        this.damage.destroy();
        this.damage = null;
        if (!this._holderGone)
            this._holder.destroy();
        this._holder = null;
    }
}
