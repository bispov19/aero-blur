// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/style.js — the glass style and the list of elements.
//
// A style is resolved in three layers:
//   1. the global values (General page),
//   2. a preset, if the element picked one (Presets page),
//   3. the element's own values, if its "custom style" switch is on.
//
// Shared by the Shell (extension.js) and the preferences window (prefs.js),
// so it only imports GLib.

import GLib from 'gi://GLib';

/** Style keys and their GVariant type. The same names are GSettings keys. */
export const STYLE_KEYS = Object.freeze({
    'blur-radius': 'i',
    'brightness': 'd',
    'noise': 'd',
    'tint-color': 's',
    'tint-opacity': 'd',
    'opacity': 'd',
    'pixelate': 'i',
    'liquid-glass': 'b',
    'liquid-intensity': 'd',
    'border': 'b',
    'border-color': 's',
    'shadow': 'b',
    'shadow-softness': 'i',
    'shadow-spread': 'i',
    'shadow-offset-y': 'i',
    'shadow-color': 's',
});

/**
 * Every element Aero Blur can put glass on.
 *  - dynamic: the dynamic mode makes sense there
 *  - image: a picture can replace the wallpaper
 *  - shadow: a shadow makes sense there (floating elements)
 */
export const ELEMENTS = Object.freeze([
    {id: 'panel', group: 'bars', dynamic: true, image: false, shadow: false},
    {id: 'dash', group: 'bars', dynamic: true, image: true, shadow: true},
    {id: 'window-list', group: 'bars', dynamic: true, image: false, shadow: false},
    {id: 'quick-settings', group: 'popups', dynamic: true, image: true, shadow: true},
    {id: 'calendar', group: 'popups', dynamic: true, image: true, shadow: true},
    {id: 'panel-menus', group: 'popups', dynamic: true, image: true, shadow: true},
    {id: 'menus', group: 'popups', dynamic: true, image: true, shadow: true},
    {id: 'notifications', group: 'popups', dynamic: true, image: true, shadow: true},
    {id: 'osd', group: 'popups', dynamic: true, image: true, shadow: true},
    {id: 'switchers', group: 'popups', dynamic: true, image: true, shadow: true},
    {id: 'workspace-switcher', group: 'popups', dynamic: true, image: true, shadow: true},
    {id: 'dialogs', group: 'popups', dynamic: true, image: true, shadow: true},
    {id: 'overview', group: 'screens', dynamic: false, image: true, shadow: false},
    {id: 'app-folders', group: 'screens', dynamic: true, image: true, shadow: true},
    {id: 'lockscreen', group: 'screens', dynamic: false, image: true, shadow: false},
    {id: 'screenshot', group: 'screens', dynamic: true, image: false, shadow: true},
]);

export const elementInfo = id => ELEMENTS.find(e => e.id === id);

/**
 * Reads the overrides dictionary (<element>-style) as plain JS values,
 * ignoring unknown keys or values of the wrong type.
 *
 * @param {Gio.Settings} settings
 * @param {string} element
 * @returns {object}
 */
export function readOverrides(settings, element) {
    const result = {};
    const dict = settings.get_value(`${element}-style`).deepUnpack();
    for (const [key, variant] of Object.entries(dict)) {
        const type = STYLE_KEYS[key];
        if (type && variant instanceof GLib.Variant && variant.get_type_string() === type)
            result[key] = variant.unpack();
    }
    return result;
}

/**
 * Writes one override value into <element>-style.
 *
 * @param {Gio.Settings} settings
 * @param {string} element
 * @param {string} key - one of STYLE_KEYS
 * @param {*} value
 */
export function writeOverride(settings, element, key, value) {
    const dict = settings.get_value(`${element}-style`).deepUnpack();
    dict[key] = new GLib.Variant(STYLE_KEYS[key], value);
    settings.set_value(`${element}-style`, new GLib.Variant('a{sv}', dict));
}

/**
 * The global style.
 *
 * @param {Gio.Settings} settings
 * @returns {object}
 */
export function readGlobalStyle(settings) {
    const style = {};
    for (const key of Object.keys(STYLE_KEYS))
        style[key] = settings.get_value(key).unpack();
    return style;
}

/** Keeps only known keys with values of the right JS type. */
export function cleanStyle(style) {
    const clean = {};
    for (const [key, type] of Object.entries(STYLE_KEYS)) {
        const value = style?.[key];
        if (type === 'b' && typeof value === 'boolean')
            clean[key] = value;
        else if (type === 's' && typeof value === 'string')
            clean[key] = value;
        else if ((type === 'i' || type === 'd') && Number.isFinite(value))
            clean[key] = type === 'i' ? Math.round(value) : value;
    }
    return clean;
}

/**
 * The saved presets: [{id, name, style}]. A broken value gives an empty list.
 *
 * @param {Gio.Settings} settings
 * @returns {Array<{id: string, name: string, style: object}>}
 */
export function readPresets(settings) {
    try {
        const list = JSON.parse(settings.get_string('presets'));
        if (!Array.isArray(list))
            return [];
        return list
            .filter(p => p && typeof p.id === 'string' && typeof p.name === 'string')
            .map(p => ({id: p.id, name: p.name, style: cleanStyle(p.style)}));
    } catch {
        return [];
    }
}

export function writePresets(settings, presets) {
    settings.set_string('presets', JSON.stringify(presets));
}

/**
 * The style an element must use.
 *
 * @param {Gio.Settings} settings
 * @param {string} element
 * @returns {object}
 */
export function resolveStyle(settings, element) {
    const style = readGlobalStyle(settings);
    const presetId = settings.get_string(`${element}-preset`);
    if (presetId) {
        const preset = readPresets(settings).find(p => p.id === presetId);
        if (preset)
            Object.assign(style, preset.style);
    }
    if (settings.get_boolean(`${element}-custom`))
        Object.assign(style, readOverrides(settings, element));
    if (!elementInfo(element)?.shadow)
        style.shadow = false;
    return style;
}

/**
 * Where and how the glass of an element is drawn.
 *
 * @param {Gio.Settings} settings
 * @param {string} element
 * @returns {{mode: string, radius: number, image: string}}
 */
export function resolveOptions(settings, element) {
    const info = elementInfo(element);
    const mode = settings.get_string(`${element}-mode`);
    return {
        mode: info?.dynamic && mode === 'dynamic' ? 'dynamic' : 'static',
        radius: settings.get_int(`${element}-radius`),
        image: info?.image ? settings.get_string(`${element}-image`) : '',
    };
}

/**
 * Parses "#rrggbb", "#rrggbbaa", "rgb(r,g,b)" or "rgba(r,g,b,a)". Anything
 * else falls back to transparent black, so a bad value never breaks drawing.
 *
 * @param {string} text
 * @returns {{r: number, g: number, b: number, a: number}} r,g,b 0–255, a 0–1
 */
export function parseColor(text) {
    const clamp = (v, max) => Math.min(max, Math.max(0, Number(v) || 0));
    const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i.exec(text ?? '');
    if (hex) {
        return {
            r: parseInt(hex[1], 16), g: parseInt(hex[2], 16), b: parseInt(hex[3], 16),
            a: hex[4] ? parseInt(hex[4], 16) / 255 : 1,
        };
    }
    const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(text ?? '');
    if (rgb) {
        return {
            r: Math.round(clamp(rgb[1], 255)), g: Math.round(clamp(rgb[2], 255)),
            b: Math.round(clamp(rgb[3], 255)), a: rgb[4] === undefined ? 1 : clamp(rgb[4], 1),
        };
    }
    return {r: 0, g: 0, b: 0, a: 0};
}
