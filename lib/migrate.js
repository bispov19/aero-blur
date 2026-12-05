// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/migrate.js — brings saved settings up to date when a new version of
// Aero Blur changes what a setting means. Runs at enable() and when the
// preferences open; each step runs once, then "settings-version" moves on.
//
// To change a setting in a future version: add a step to STEPS (never edit
// an old one) and the schema keeps working for everyone who updates.

import GLib from 'gi://GLib';

import {LOOKS, lookPresetId, lookStyle} from './looks.js';
import {ELEMENTS, readPresets, writePresets} from './style.js';

export const SETTINGS_VERSION = 3;

const STEPS = [
    // 0 → 1 (Aero Blur 0.3): custom styles saved before 0.3 may hold keys of
    // the wrong type; keep only valid ones. Nothing else changed meaning.
    settings => {
        for (const {id} of ELEMENTS) {
            const key = `${id}-style`;
            const dict = settings.get_value(key).deepUnpack();
            const clean = {};
            for (const [name, value] of Object.entries(dict)) {
                if (value instanceof GLib.Variant)
                    clean[name] = value;
            }
            settings.set_value(key, new GLib.Variant('a{sv}', clean));
        }
    },

    // 1 → 2 (Aero Blur 0.5): popups blur what is really behind them by
    // default (dynamic), and every ready-made style gained a reading veil
    // that keeps text readable over bright windows. Popups move to the
    // dynamic mode, and styles applied before get their new values.
    settings => {
        for (const {id, group, dynamic} of ELEMENTS) {
            if (group === 'popups' && dynamic)
                settings.set_string(`${id}-mode`, 'dynamic');
        }
        const presets = readPresets(settings).map(preset => {
            const look = LOOKS.find(l => lookPresetId(l) === preset.id);
            return look ? {...preset, style: lookStyle(look)} : preset;
        });
        writePresets(settings, presets);
    },

    // 2 → 3 (Aero Blur 0.6): an open app folder blurs the app grid behind
    // it (dynamic) instead of showing the wallpaper.
    settings => {
        settings.set_string('app-folders-mode', 'dynamic');
    },
];

/**
 * @param {Gio.Settings} settings
 * @returns {boolean} whether anything was migrated
 */
export function migrate(settings) {
    const version = settings.get_int('settings-version');
    if (version >= SETTINGS_VERSION)
        return false;
    for (let step = Math.max(0, version); step < SETTINGS_VERSION; step++) {
        try {
            STEPS[step](settings);
        } catch (e) {
            console.warn(`Aero Blur: settings migration step ${step} failed: ${e.message}`);
        }
    }
    settings.set_int('settings-version', SETTINGS_VERSION);
    return true;
}
