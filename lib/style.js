// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/style.js — the glass style: which values exist and how an element's
// style is resolved (global values, optionally overridden per element).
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
});

/** Elements that can be customized. Each has <id>-enabled, -custom, -style keys. */
export const ELEMENTS = Object.freeze(['panel']);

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

/**
 * The style an element must use: the global values, with the element's own
 * values on top when its "custom" switch is on.
 *
 * @param {Gio.Settings} settings
 * @param {string} element
 * @returns {object}
 */
export function resolveStyle(settings, element) {
    const style = readGlobalStyle(settings);
    if (settings.get_boolean(`${element}-custom`))
        Object.assign(style, readOverrides(settings, element));
    return style;
}

/**
 * Parses "#rrggbb", "rgb(r,g,b)" or "rgba(r,g,b,a)" into 0–255 channels.
 * Anything else falls back to black, so a bad value never breaks the CSS.
 *
 * @param {string} text
 * @returns {{r: number, g: number, b: number}}
 */
export function parseColor(text) {
    const clamp = v => Math.min(255, Math.max(0, Math.round(Number(v) || 0)));
    const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text ?? '');
    if (hex)
        return {r: parseInt(hex[1], 16), g: parseInt(hex[2], 16), b: parseInt(hex[3], 16)};
    const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(text ?? '');
    if (rgb)
        return {r: clamp(rgb[1]), g: clamp(rgb[2]), b: clamp(rgb[3])};
    return {r: 0, g: 0, b: 0};
}
