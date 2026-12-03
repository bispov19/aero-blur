// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/blurLayer.js — a piece of static frosted glass.
//
// How it stays cheap:
//   - The layer holds its own copy of the wallpaper of one monitor (a
//     Meta.BackgroundActor made by the Shell's BackgroundManager).
//   - That copy gets a Shell.BlurEffect in ACTOR mode. In this mode the
//     effect blurs the actor once and keeps the result in a texture; it only
//     blurs again when the wallpaper itself changes or when a property of the
//     effect (radius, brightness) is changed.
//   - The layer clips that blurred wallpaper to its own size and places it so
//     it lines up with the real wallpaper under it. Painting it afterwards is
//     just drawing a cached texture.
//   Nothing here reads what is on screen, so windows moving behind the glass
//   never cause a new blur, and there are no timers.
//
// Tint and grain are two plain layers on top: a colored St.Widget and a grid
// of tiles sharing one grain texture (lib/noise.js).

import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {createNoiseActor} from './noise.js';
import {parseColor} from './style.js';

const BLUR_EFFECT_NAME = 'aero-blur-static';

export class BlurLayer {
    /**
     * @param {object} params
     * @param {string} params.name - actor name, useful in Looking Glass
     * @param {number} params.monitorIndex - whose wallpaper to use
     */
    constructor({name, monitorIndex}) {
        this.monitorIndex = monitorIndex;

        this.actor = new St.Widget({
            name,
            style_class: 'aero-blur-layer',
            clip_to_allocation: true,
            reactive: false,
        });

        // The monitor-sized wallpaper copy, moved so it lines up with the screen.
        this._wallpaper = new Clutter.Actor({name: `${name}-wallpaper`});
        // Opacity is applied when the cached blur is drawn; no extra buffer.
        this._wallpaper.set_offscreen_redirect(0);
        this._blur = new Shell.BlurEffect({mode: Shell.BlurMode.ACTOR});
        this._wallpaper.add_effect_with_name(BLUR_EFFECT_NAME, this._blur);
        this.actor.add_child(this._wallpaper);

        this._backgroundManager = new Background.BackgroundManager({
            container: this._wallpaper,
            monitorIndex,
            controlPosition: false,
            vignette: false,
        });

        this._tint = new St.Widget({name: `${name}-tint`});
        this._fill(this._tint);
        this.actor.add_child(this._tint);

        this._name = name;
        this._noise = null;
        this._noiseStrength = 0;

        this.updateMonitor();
    }

    _fill(child) {
        child.add_constraint(new Clutter.BindConstraint({
            source: this.actor,
            coordinate: Clutter.BindCoordinate.SIZE,
        }));
    }

    /**
     * Sizes the wallpaper copy and the grain to the monitor.
     */
    updateMonitor() {
        const monitor = Main.layoutManager.monitors[this.monitorIndex];
        if (!monitor)
            return;
        this._wallpaper.set_size(monitor.width, monitor.height);

        this._noise?.destroy();
        this._noise = createNoiseActor(`${this._name}-noise`, monitor.width, monitor.height);
        this.actor.add_child(this._noise);
        this._applyNoise();
    }

    _applyNoise() {
        this._noise.visible = this._noiseStrength > 0;
        this._noise.opacity = Math.round(255 * this._noiseStrength);
    }

    /**
     * Lines up the wallpaper copy with the screen, given where the layer
     * itself is, in stage coordinates.
     *
     * @param {number} stageX
     * @param {number} stageY
     */
    setStagePosition(stageX, stageY) {
        const monitor = Main.layoutManager.monitors[this.monitorIndex];
        if (monitor)
            this._wallpaper.set_position(monitor.x - stageX, monitor.y - stageY);
    }

    /**
     * Applies a resolved style (see lib/style.js). Only changed values touch
     * the blur effect, so unrelated settings do not cause a new blur.
     *
     * @param {object} style
     */
    applyStyle(style) {
        const radius = Math.max(0, Math.round(style['blur-radius']));
        if (this._blur.radius !== radius)
            this._blur.radius = radius;
        const brightness = Math.min(1, Math.max(0, style.brightness));
        if (Math.abs(this._blur.brightness - brightness) > 0.001)
            this._blur.brightness = brightness;

        this._wallpaper.opacity = Math.round(255 * Math.min(1, Math.max(0, style.opacity)));

        const {r, g, b} = parseColor(style['tint-color']);
        const alpha = Math.min(1, Math.max(0, style['tint-opacity']));
        this._tint.visible = alpha > 0;
        this._tint.style = `background-color: rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)});`;

        this._noiseStrength = Math.min(1, Math.max(0, style.noise));
        this._applyNoise();
    }

    destroy() {
        this._backgroundManager?.destroy();
        this._backgroundManager = null;
        this.actor.destroy();
        this.actor = null;
        this._wallpaper = null;
        this._blur = null;
        this._tint = null;
        this._noise = null;
    }
}
