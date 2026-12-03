// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/components/panel.js — static glass behind the top bar.
//
// The glass lives in a container placed right below
// Main.layoutManager.panelBox (the top bar's container), not inside the bar:
// the bar lays out its own children by hand, so it would never give ours a
// size. A BindConstraint keeps the container on the bar's position and size,
// and property bindings make it follow the bar when it hides (fullscreen),
// fades or slides.
//
// In the Overview the top bar is already transparent over GNOME's own
// background, so the glass fades out there and back in afterwards.

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {BlurLayer} from '../blurLayer.js';

const FOLLOWED_PROPERTIES = ['visible', 'opacity', 'translation-y'];
const FADE_TIME = 250;

export class PanelBlur {
    static id = 'panel';

    /**
     * @param {function(): object} getStyle - returns the resolved style
     */
    constructor(getStyle) {
        this._getStyle = getStyle;
        this._container = null;
        this._layer = null;
        this._bindings = [];
    }

    enable() {
        Main.panel.add_style_class_name('aero-blur-panel');

        Main.layoutManager.connectObject('monitors-changed',
            () => this._rebuild(), this);
        St.ThemeContext.get_for_stage(global.stage).connectObject('notify::scale-factor',
            () => this._rebuild(), this);
        Main.overview.connectObject(
            'showing', () => this._fade(false),
            'hiding', () => this._fade(true),
            this);

        this._build();
    }

    updateStyle() {
        this._layer?.applyStyle(this._getStyle());
    }

    _build() {
        const {layoutManager} = Main;
        const panelBox = layoutManager.panelBox;
        const parent = panelBox.get_parent();
        const monitorIndex = layoutManager.primaryIndex;
        if (!parent || monitorIndex < 0 || !layoutManager.monitors[monitorIndex])
            return;

        this._container = new St.Widget({name: 'aero-blur-panel', reactive: false});
        this._container.add_constraint(new Clutter.BindConstraint({
            source: panelBox,
            coordinate: Clutter.BindCoordinate.ALL,
        }));
        parent.insert_child_below(this._container, panelBox);
        this._bindings = FOLLOWED_PROPERTIES.map(prop =>
            panelBox.bind_property(prop, this._container, prop, GObject.BindingFlags.SYNC_CREATE));

        this._layer = new BlurLayer({name: 'aero-blur-panel-glass', monitorIndex});
        this._layer.actor.add_constraint(new Clutter.BindConstraint({
            source: this._container,
            coordinate: Clutter.BindCoordinate.SIZE,
        }));
        this._container.add_child(this._layer.actor);

        // Keep the blurred wallpaper lined up if something moves the bar
        // (another extension can take it to the bottom of the screen).
        const align = () => this._layer?.setStagePosition(panelBox.x, panelBox.y);
        panelBox.connectObject('notify::x', align, 'notify::y', align, this);
        align();
        this._layer.applyStyle(this._getStyle());

        const inOverview = Main.overview.visible && !Main.overview.animationInProgress;
        this._layer.actor.opacity = inOverview ? 0 : 255;
        this._layer.actor.visible = !inOverview;
    }

    _fade(show) {
        const actor = this._layer?.actor;
        if (!actor)
            return;
        actor.remove_all_transitions();
        actor.visible = true;
        actor.ease({
            opacity: show ? 255 : 0,
            duration: FADE_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                actor.visible = show;
            },
        });
    }

    _destroyLayer() {
        Main.layoutManager.panelBox.disconnectObject(this);
        for (const binding of this._bindings)
            binding.unbind();
        this._bindings = [];
        this._layer?.destroy();
        this._layer = null;
        this._container?.destroy();
        this._container = null;
    }

    _rebuild() {
        this._destroyLayer();
        this._build();
    }

    disable() {
        Main.layoutManager.disconnectObject(this);
        St.ThemeContext.get_for_stage(global.stage).disconnectObject(this);
        Main.overview.disconnectObject(this);
        this._destroyLayer();
        Main.panel.remove_style_class_name('aero-blur-panel');
    }
}
