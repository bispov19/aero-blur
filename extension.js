// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// extension.js — entry point. enable() starts the elements the user turned
// on; disable() stops all of them and leaves nothing behind.
//
// Each element of the Shell (top bar, quick settings, dash…) is one class in
// lib/elements/. An element that is switched off is never created, so it
// adds no effects, signals or hooks. If one element fails, the error is
// logged and the others keep working.

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {DashElement, PanelElement, WindowListElement} from './lib/elements/bars.js';
import {
    CalendarElement, DialogsElement, MenusElement, NotificationsElement, OsdElement,
    PanelMenusElement, QuickSettingsElement, SwitchersElement, WorkspaceSwitcherElement,
} from './lib/elements/popups.js';
import {
    AppFoldersElement, LockscreenElement, OverviewElement, ScreenshotElement,
} from './lib/elements/screens.js';
import * as Hooks from './lib/hooks.js';
import {BackdropRegistry} from './lib/render/backdrops.js';
import {releaseSharedResources} from './lib/render/glassEffect.js';
import {STYLE_KEYS, resolveOptions, resolveStyle} from './lib/style.js';

const ELEMENT_CLASSES = [
    PanelElement, DashElement, WindowListElement,
    QuickSettingsElement, CalendarElement, PanelMenusElement, MenusElement,
    NotificationsElement, OsdElement, SwitchersElement, WorkspaceSwitcherElement,
    DialogsElement, OverviewElement, AppFoldersElement, LockscreenElement, ScreenshotElement,
];

const ELEMENT_KEY = /^(.+)-(enabled|mode|radius|preset|image|custom|style)$/;

export default class AeroBlurExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._registry = new BackdropRegistry();
        this._active = new Map();
        this._context = {
            settings: this._settings,
            registry: this._registry,
            styleFor: id => resolveStyle(this._settings, id),
            optionsFor: id => resolveOptions(this._settings, id),
        };

        this._settings.connectObject('changed', (_settings, key) => this._onSettingChanged(key), this);

        for (const ElementClass of ELEMENT_CLASSES)
            this._sync(ElementClass);
    }

    // This extension also runs on the lock screen ("unlock-dialog" session
    // mode) so the lock screen and its quick settings get the glass too. In
    // that mode only Shell surfaces get glass; nothing reads the user's data.
    disable() {
        this._settings.disconnectObject(this);
        for (const id of [...this._active.keys()])
            this._stop(id);
        Hooks.restoreAll();
        this._registry.destroy();
        this._registry = null;
        this._active = null;
        this._context = null;
        this._settings = null;
        releaseSharedResources();
    }

    _onSettingChanged(key) {
        if (key in STYLE_KEYS || key === 'presets') {
            for (const id of this._active.keys())
                this._updateStyle(id);
            return;
        }
        const match = ELEMENT_KEY.exec(key);
        if (!match)
            return;
        const [, id, what] = match;
        if (what === 'enabled') {
            const ElementClass = ELEMENT_CLASSES.find(C => C.id === id);
            if (ElementClass)
                this._sync(ElementClass);
        } else if (this._active.has(id)) {
            this._updateStyle(id);
        }
    }

    _sync(ElementClass) {
        const wanted = this._settings.get_boolean(`${ElementClass.id}-enabled`);
        if (wanted && !this._active.has(ElementClass.id))
            this._start(ElementClass);
        else if (!wanted && this._active.has(ElementClass.id))
            this._stop(ElementClass.id);
    }

    _start(ElementClass) {
        const element = new ElementClass(this._context);
        try {
            element.enable();
            this._active.set(ElementClass.id, element);
        } catch (e) {
            console.error(`Aero Blur: could not start "${ElementClass.id}":`, e);
            try {
                element.disable();
            } catch (cleanupError) {
                console.error(`Aero Blur: could not clean up "${ElementClass.id}":`, cleanupError);
            }
        }
    }

    _stop(id) {
        const element = this._active.get(id);
        this._active.delete(id);
        try {
            element.disable();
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
