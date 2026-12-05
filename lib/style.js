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
    'contrast': 'd',
    'saturation': 'd',
    'noise': 'd',
    'tint-color': 's',
    'tint-opacity': 'd',
    'tint-blend': 's',
    'effect-order': 'as',
    'opacity': 'd',
    'pixelate': 'i',
    'liquid-glass': 'b',
    'liquid-intensity': 'd',
    'liquid-bezel': 'i',
    'liquid-curve': 'd',
    'liquid-thickness': 'd',
    'liquid-glare': 'd',
    'liquid-glare-angle': 'i',
    'liquid-glare-width': 'd',
    'liquid-two-sided': 'b',
    'liquid-specular': 'd',
    'liquid-edge-shadow': 'd',
    'liquid-edge-glow': 'd',
    'liquid-dispersion': 'd',
    'liquid-sheen': 'd',
    'text-guard': 'd',
    'veil': 'd',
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
    {id: 'panel', group: 'bars', dynamic: true, image: false, shadow: false, shape: 'bar'},
    {id: 'dash', group: 'bars', dynamic: true, image: true, shadow: true, shape: 'dock'},
    {id: 'window-list', group: 'bars', dynamic: true, image: false, shadow: false, shape: 'bar'},
    {id: 'quick-settings', group: 'popups', veil: true, dynamic: true, image: true, shadow: true, shape: 'popup'},
    {id: 'quick-settings-submenus', group: 'popups', veil: true, dynamic: true, image: false, shadow: false, shape: 'card'},
    {id: 'calendar', group: 'popups', veil: true, dynamic: true, image: true, shadow: true, shape: 'popup'},
    {id: 'calendar-messages', group: 'popups', veil: true, dynamic: true, image: false, shadow: false, shape: 'card'},
    {id: 'panel-menus', group: 'popups', veil: true, dynamic: true, image: true, shadow: true, shape: 'popup'},
    {id: 'menus', group: 'popups', veil: true, dynamic: true, image: true, shadow: true, shape: 'popup'},
    {id: 'notifications', group: 'popups', veil: true, dynamic: true, image: true, shadow: true, shape: 'card'},
    {id: 'osd', group: 'popups', veil: true, dynamic: true, image: true, shadow: true, shape: 'pill'},
    {id: 'switchers', group: 'popups', veil: true, dynamic: true, image: true, shadow: true, shape: 'popup'},
    {id: 'workspace-switcher', group: 'popups', veil: true, dynamic: true, image: true, shadow: true, shape: 'pill'},
    {id: 'dialogs', group: 'popups', veil: true, dynamic: true, image: true, shadow: true, shape: 'popup'},
    {id: 'candidates', group: 'popups', veil: true, dynamic: true, image: false, shadow: true, shape: 'card'},
    {id: 'resize-popup', group: 'popups', veil: true, dynamic: true, image: false, shadow: true, shape: 'pill'},
    {id: 'keyboard', group: 'bars', dynamic: true, image: true, shadow: false, shape: 'bar'},
    {id: 'overview', group: 'screens', neutral: true, dynamic: false, image: true, shadow: false, shape: 'screen'},
    {id: 'app-folders', group: 'screens', veil: true, dynamic: true, preferDynamic: true, image: true, shadow: true, shape: 'popup'},
    {id: 'lockscreen', group: 'screens', neutral: true, dynamic: false, image: true, shadow: false, shape: 'screen'},
    {id: 'screenshot', group: 'screens', veil: true, dynamic: true, image: false, shadow: true, shape: 'pill'},
    {id: 'coverflow', group: 'screens', neutral: true, dynamic: false, image: true, shadow: false, shape: 'screen'},
]);

/** The color effects whose order can be changed. */
export const COLOR_EFFECTS = Object.freeze(['brightness', 'contrast', 'saturation', 'tint', 'noise']);

/** A complete, valid effect order (unknown names dropped, missing ones added). */
export function effectOrder(order) {
    const list = Array.isArray(order) ? order.filter(e => COLOR_EFFECTS.includes(e)) : [];
    const unique = [...new Set(list)];
    for (const effect of COLOR_EFFECTS) {
        if (!unique.includes(effect))
            unique.push(effect);
    }
    return unique;
}

export const TINT_BLENDS = Object.freeze(['normal', 'multiply', 'screen', 'overlay', 'soft-light']);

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
            result[key] = variant.deepUnpack();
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
        style[key] = settings.get_value(key).deepUnpack();
    return style;
}

/** Keeps only known keys with values of the right JS type. */
export function cleanStyle(style) {
    const clean = {};
    for (const [key, type] of Object.entries(STYLE_KEYS)) {
        const value = style?.[key];
        if (type === 'b' && typeof value === 'boolean')
            clean[key] = value;
        else if (type === 'as' && Array.isArray(value))
            clean[key] = value.filter(v => typeof v === 'string');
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

const SCREEN_MIN_BLUR = 30;

/** Keeps the wallpaper's colors: never lighter, tinted or more saturated. */
export function neutralize(style) {
    // A whole screen is blurred enough for what is on top (icons, labels,
    // the clock) to stand out clearly from the wallpaper.
    style['blur-radius'] = Math.max(SCREEN_MIN_BLUR, style['blur-radius']);
    style.brightness = Math.min(1, style.brightness);
    style['tint-opacity'] = 0;
    style.saturation = 1;
    style.contrast = 1;
    style['liquid-glass'] = false;
    return style;
}

/**
 * The style an element must use.
 *
 * @param {Gio.Settings} settings
 * @param {string} element
 * @returns {object}
 */
export function resolveStyle(settings, element, scheme = 'dark') {
    const style = readGlobalStyle(settings);
    // An element's own preset wins; otherwise the light or dark preset when
    // "follow the system style" is on.
    let presetId = settings.get_string(`${element}-preset`);
    if (!presetId && settings.get_boolean('follow-scheme'))
        presetId = settings.get_string(scheme === 'light' ? 'light-preset' : 'dark-preset');
    if (presetId) {
        const preset = readPresets(settings).find(p => p.id === presetId);
        if (preset)
            Object.assign(style, preset.style);
    }
    if (settings.get_boolean(`${element}-custom`))
        Object.assign(style, readOverrides(settings, element));
    if (!elementInfo(element)?.shadow)
        style.shadow = false;
    // The reading veil is for surfaces with text on them (popups, dialogs…),
    // not for bars, docks or whole screens.
    if (!elementInfo(element)?.veil)
        style.veil = 0;
    // Whole screens (Overview, lock screen…) keep the wallpaper's colors:
    // blurred, possibly darker, never lighter, tinted or more saturated, so
    // opening the Overview or the app grid does not wash the colors out.
    if (elementInfo(element)?.neutral)
        neutralize(style);
    style['effect-order'] = effectOrder(style['effect-order']);
    if (!TINT_BLENDS.includes(style['tint-blend']))
        style['tint-blend'] = 'normal';
    return style;
}

const CORNERS = {all: [1, 1, 1, 1], top: [1, 1, 0, 0], bottom: [0, 0, 1, 1], none: [0, 0, 0, 0]};
const IMAGE_MODES = ['cover', 'stretch', 'tile'];

/**
 * Where and how the glass of an element is drawn.
 *
 * @param {Gio.Settings} settings
 * @param {string} element
 * @returns {{mode: string, radius: number, corners: number[], keepTheme: boolean,
 *   image: string, imageMode: string, imageBlend: number}}
 */
export function resolveOptions(settings, element) {
    const info = elementInfo(element);
    const mode = settings.get_string(`${element}-mode`);
    const imageMode = settings.get_string(`${element}-image-mode`);
    return {
        mode: info?.dynamic && mode === 'dynamic' ? 'dynamic' : 'static',
        radius: settings.get_int(`${element}-radius`),
        // top-left, top-right, bottom-right, bottom-left
        corners: CORNERS[settings.get_string(`${element}-corners`)] ?? CORNERS.all,
        keepTheme: settings.get_boolean(`${element}-keep-theme`),
        image: info?.image ? settings.get_string(`${element}-image`) : '',
        imageMode: IMAGE_MODES.includes(imageMode) ? imageMode : 'cover',
        imageBlend: settings.get_double(`${element}-image-blend`),
        fade: 'off',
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
