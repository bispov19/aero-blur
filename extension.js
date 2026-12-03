// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// extension.js — entry point. enable() starts the components the user
// turned on; disable() stops all of them and leaves nothing behind.
//
// Each element of the Shell (top bar, popups, overview…) is one component
// with enable(), updateStyle() and disable(). A component that is switched
// off is never created, so it adds no actors, effects or signals. If one
// component fails, the error is logged and the others keep working.

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {PanelBlur} from './lib/components/panel.js';
import {releaseNoiseContent} from './lib/noise.js';
import {STYLE_KEYS, resolveStyle} from './lib/style.js';

const COMPONENTS = [PanelBlur];

export default class AeroBlurExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._active = new Map();

        this._settings.connectObject('changed', (_settings, key) => this._onSettingChanged(key), this);

        for (const Component of COMPONENTS)
            this._sync(Component);
    }

    disable() {
        this._settings.disconnectObject(this);
        for (const id of [...this._active.keys()])
            this._stop(id);
        this._active = null;
        this._settings = null;
        releaseNoiseContent();
    }

    _onSettingChanged(key) {
        const Component = COMPONENTS.find(C => key === `${C.id}-enabled`);
        if (Component) {
            this._sync(Component);
            return;
        }

        if (key in STYLE_KEYS) {
            for (const id of this._active.keys())
                this._updateStyle(id);
            return;
        }

        const match = /^(.+)-(custom|style)$/.exec(key);
        if (match && this._active.has(match[1]))
            this._updateStyle(match[1]);
    }

    _sync(Component) {
        const wanted = this._settings.get_boolean(`${Component.id}-enabled`);
        if (wanted && !this._active.has(Component.id))
            this._start(Component);
        else if (!wanted && this._active.has(Component.id))
            this._stop(Component.id);
    }

    _start(Component) {
        const component = new Component(() => resolveStyle(this._settings, Component.id));
        try {
            component.enable();
            this._active.set(Component.id, component);
        } catch (e) {
            console.error(`Aero Blur: could not start "${Component.id}":`, e);
            try {
                component.disable();
            } catch (cleanupError) {
                console.error(`Aero Blur: could not clean up "${Component.id}":`, cleanupError);
            }
        }
    }

    _stop(id) {
        const component = this._active.get(id);
        this._active.delete(id);
        try {
            component.disable();
        } catch (e) {
            console.error(`Aero Blur: could not stop "${id}":`, e);
        }
    }

    _updateStyle(id) {
        try {
            this._active.get(id).updateStyle();
        } catch (e) {
            console.error(`Aero Blur: could not update "${id}":`, e);
        }
    }
}
