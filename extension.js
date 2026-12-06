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
//
// Besides the settings, three things of the system change how the glass is
// drawn, and all of them are followed by signals (no polling):
//   - power saver mode (it can force the light static glass, or turn the
//     glass off),
//   - the light or dark style of the Shell (presets per style, and the
//     direction of the text contrast guard),
//   - the settings themselves.

import Gio from 'gi://Gio';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {DashElement, KeyboardElement, PanelElement, WindowListElement} from './lib/elements/bars.js';
import {
    CalendarElement, CalendarMessagesElement, CandidatesElement, DialogsElement, MenusElement,
    NotificationsElement, OsdElement, PanelMenusElement, QuickSettingsElement,
    QuickSettingsSubmenusElement, ResizePopupElement, SwitchersElement, WorkspaceSwitcherElement,
} from './lib/elements/popups.js';
import {
    AppFoldersElement, CoverflowElement, LockscreenElement, OverviewElement, ScreenshotElement,
} from './lib/elements/screens.js';
import {SKIP_CLASS} from './lib/glassHost.js';
import * as Hooks from './lib/hooks.js';
import * as Log from './lib/log.js';
import {migrate} from './lib/migrate.js';
import {
    KIND_PREFIX, RADIUS_THEME_CLASS, SURFACE_CLASS, SURFACE_KINDS, SurfaceWatcher,
} from './lib/surfaces.js';
import {BackdropRegistry} from './lib/render/backdrops.js';
import {releaseSharedResources} from './lib/render/glassEffect.js';
import {STYLE_KEYS, elementInfo, resolveOptions, resolveStyle} from './lib/style.js';

const ELEMENT_CLASSES = [
    PanelElement, DashElement, WindowListElement, KeyboardElement,
    QuickSettingsElement, QuickSettingsSubmenusElement, CalendarElement, CalendarMessagesElement,
    PanelMenusElement, MenusElement, NotificationsElement, OsdElement, SwitchersElement,
    WorkspaceSwitcherElement, DialogsElement, CandidatesElement, ResizePopupElement,
    OverviewElement, AppFoldersElement, LockscreenElement, ScreenshotElement, CoverflowElement,
];

const ELEMENT_KEY =
    /^(.+)-(enabled|mode|radius|corners|keep-theme|preset|image|image-mode|image-blend|custom|style)$/;
const EVERYONE_KEYS = new Set(['presets', 'follow-scheme', 'light-preset', 'dark-preset',
    'text-contrast', 'text-contrast-level', 'power-saver']);
const GRADIENT_KEYS = {'panel': 'panel-gradient', 'window-list': 'window-list-gradient'};

export default class AeroBlurExtension extends Extension {
    enable() {
        // What other extensions can read (INTEGRATION.md):
        //   Main.extensionManager.lookup('aero-blur@bispov19')?.stateObj?.coexist
        this._surfaces = new SurfaceWatcher(id => this._active?.get(id) ?? null);
        this.coexist = Object.freeze({
            version: 2,
            skipClass: SKIP_CLASS,
            glassClass: 'aero-blur-glass',
            surfaceClass: SURFACE_CLASS,
            kindPrefix: KIND_PREFIX,
            radiusThemeClass: RADIUS_THEME_CLASS,
            kinds: SURFACE_KINDS,
            surface: actor => this._surfaces?.add(actor),
        });
        this._settings = this.getSettings();
        migrate(this._settings);
        Log.setDebug(this._settings.get_boolean('debug'));

        this._registry = new BackdropRegistry();
        this._active = new Map();
        this._context = {
            settings: this._settings,
            registry: this._registry,
            styleFor: id => this._styleFor(id),
            optionsFor: id => this._optionsFor(id),
        };

        this._power = Gio.PowerProfileMonitor.dup_default();
        this._power.connectObject('notify::power-saver-enabled', () => this._syncAll(), this);
        St.Settings.get().connectObject('notify::color-scheme', () => this._restyleAll(), this);
        St.ThemeContext.get_for_stage(global.stage).connectObject('changed', () => this._restyleAll(), this);
        this._settings.connectObject('changed', (_settings, key) => this._onSettingChanged(key), this);

        this._syncAll();
        // Other extensions' popups (INTEGRATION.md), once the elements run.
        this._surfaces.enable();
    }

    // This extension also runs on the lock screen ("unlock-dialog" session
    // mode) so the lock screen and its quick settings get the glass too. In
    // that mode only Shell surfaces get glass; nothing reads the user's data.
    disable() {
        this._settings.disconnectObject(this);
        this._power.disconnectObject(this);
        St.Settings.get().disconnectObject(this);
        St.ThemeContext.get_for_stage(global.stage).disconnectObject(this);
        this._surfaces.disable();
        this._surfaces = null;
        for (const id of [...this._active.keys()])
            this._stop(id);
        Hooks.restoreAll();
        this._registry.destroy();
        this._registry = null;
        this._active = null;
        this._context = null;
        this._power = null;
        this._settings = null;
        this.coexist = null;
        releaseSharedResources();
    }

    /** "ignore", "static" or "off", while the system is in power saver mode. */
    _powerPolicy() {
        if (!this._power?.power_saver_enabled)
            return 'ignore';
        const policy = this._settings.get_string('power-saver');
        return ['static', 'off'].includes(policy) ? policy : 'ignore';
    }

    _scheme() {
        return Main.getStyleVariant() === 'light' ? 'light' : 'dark';
    }

    _styleFor(id) {
        const style = resolveStyle(this._settings, id, this._scheme());
        if (this._powerPolicy() === 'static')
            style['liquid-glass'] = false;
        return style;
    }

    _optionsFor(id) {
        const options = resolveOptions(this._settings, id);
        if (this._powerPolicy() === 'static')
            options.mode = 'static';

        // Readability. The Shell's dark style has light text, so the glass
        // is held back from getting too bright (and the reading veil is dark);
        // the light style the other way round. How strongly is part of each
        // style ("text-guard"); the veil only exists on surfaces with text.
        const style = this._styleFor(id);
        const light = this._scheme() === 'light';
        options.lumaMax = 1;
        options.lumaMin = 0;
        options.veilColor = light ? [1, 1, 1] : [30 / 255, 30 / 255, 33 / 255];
        options.veilOn = elementInfo(id)?.veil === true;
        if (this._settings.get_string('text-contrast') === 'auto') {
            const guard = Math.min(1, Math.max(0, style['text-guard'] ?? 0.8));
            if (light)
                options.lumaMin = 0.65 * guard;
            else
                options.lumaMax = 1 - 0.65 * guard;
        }
        if (GRADIENT_KEYS[id])
            options.fade = this._settings.get_string(GRADIENT_KEYS[id]);
        return options;
    }

    _onSettingChanged(key) {
        if (key === 'debug') {
            Log.setDebug(this._settings.get_boolean('debug'));
            return;
        }
        if (key === 'power-saver') {
            this._syncAll();
            return;
        }
        if (key in STYLE_KEYS || EVERYONE_KEYS.has(key)) {
            this._restyleAll();
            return;
        }
        const gradientOf = Object.keys(GRADIENT_KEYS).find(id => GRADIENT_KEYS[id] === key);
        if (gradientOf) {
            if (this._active.has(gradientOf))
                this._updateStyle(gradientOf);
            return;
        }
        const element = [...this._active.values()].find(e => e.ownsKey?.(key));
        if (element) {
            element.onOwnSetting(key);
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

    _syncAll() {
        for (const ElementClass of ELEMENT_CLASSES)
            this._sync(ElementClass);
        this._restyleAll();
    }

    _restyleAll() {
        for (const id of this._active.keys())
            this._updateStyle(id);
    }

    _sync(ElementClass) {
        const wanted = this._powerPolicy() !== 'off' &&
            this._settings.get_boolean(`${ElementClass.id}-enabled`);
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
            this._surfaces?.sync(ElementClass.id);
            Log.debug(`started ${ElementClass.id}`);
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
            this._surfaces?.dropped(id);
            Log.debug(`stopped ${id}`);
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
