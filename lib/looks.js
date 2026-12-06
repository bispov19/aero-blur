// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/looks.js — the ready-made styles ("looks") and where they can go.
//
// A look is a complete style: every value of the glass, including its
// reading veil and how much it protects the readability of the Shell's text
// (every look stays readable over any window behind it), so that picking "Liquid
// Glass" really gives a clear liquid glass, and "Simple blur" really gives a
// plain blur. Each look also says which mode suits it best.
//
// Applying a look to a target (popups, dock, bars, screens or everything)
// saves the look as a preset (so it can still be tuned on the Presets page),
// points the target's elements at it, turns their custom styles off and sets
// their mode. With "everything", popups get the dynamic mode and the other
// elements the static one unless told otherwise.

import {ELEMENTS, cleanStyle, readPresets, writePresets} from './style.js';

// Values common to every look unless a look says otherwise.
const BASE = {
    'blur-radius': 30, 'brightness': 1.0, 'contrast': 1.0, 'saturation': 1.0, 'noise': 0,
    'tint-color': 'rgb(255,255,255)', 'tint-opacity': 0, 'tint-blend': 'normal',
    'effect-order': ['brightness', 'contrast', 'saturation', 'tint', 'noise'],
    'opacity': 1.0, 'pixelate': 0,
    'liquid-glass': false, 'liquid-intensity': 0.6, 'liquid-bezel': 24, 'liquid-curve': 2.0,
    'liquid-thickness': 0.08, 'liquid-glare': 0.6, 'liquid-glare-angle': -60,
    'liquid-glare-width': 1.0, 'liquid-two-sided': true, 'liquid-specular': 0.5,
    'liquid-edge-shadow': 0.2, 'liquid-edge-glow': 0.3, 'liquid-dispersion': 0.3, 'liquid-sheen': 0.15,
    'border': false, 'border-color': 'rgba(255,255,255,0.22)',
    // A small, light shadow: a large one reads as a gray stain beside a
    // popup over bright windows (most visible on the side away from the
    // screen edge).
    'shadow': true, 'shadow-softness': 24, 'shadow-spread': 0, 'shadow-offset-y': 4,
    'shadow-color': 'rgba(0,0,0,0.2)', 'text-guard': 0.8, 'veil': 0.3,
};

/**
 * The looks. Names and descriptions are given by the caller (translated in
 * the preferences); here they are only identified.
 */
export const LOOKS = Object.freeze([
    {id: 'standard', mode: 'dynamic', style: {
        // The usual GNOME blur, in the tone of Blur my Shell: a moderate blur
        // of what is behind, darkened to 60 %, and on popups a translucent
        // reading veil (half dark, or half light with the light style). No
        // tint, grain, border or liquid; a small, light shadow.
        'blur-radius': 15, 'brightness': 0.6, 'tint-color': 'rgb(30,30,33)', 'tint-opacity': 0,
        'shadow-softness': 24, 'shadow-spread': 0, 'shadow-offset-y': 4, 'shadow-color': 'rgba(0,0,0,0.22)',
        'veil': 0.5, 'text-guard': 0.8,
    }},
    {id: 'liquid', mode: 'dynamic', style: {
        // Like Apple's liquid glass: clear (no white veil or tint), a light
        // blur, colors slightly more vivid, the edge bends what is behind
        // like a lens with a faint split of colors, and the light is a thin
        // line on the rim, brighter on the sides facing it. No border: the
        // rim is the border. A soft shadow; text kept readable by the
        // adaptive veil only where what is behind is too bright.
        'blur-radius': 12, 'brightness': 1.0, 'saturation': 1.15,
        'tint-color': 'rgb(255,255,255)', 'tint-opacity': 0,
        'liquid-glass': true, 'liquid-intensity': 1.0, 'liquid-bezel': 28, 'liquid-curve': 2.4,
        'liquid-thickness': 0.06, 'liquid-glare': 0.8, 'liquid-glare-angle': -60, 'liquid-glare-width': 1.0,
        'liquid-two-sided': true, 'liquid-specular': 0.6, 'liquid-edge-shadow': 0.3, 'liquid-edge-glow': 0.25,
        'liquid-dispersion': 0.35, 'liquid-sheen': 0,
        'border': false,
        'shadow-softness': 30, 'shadow-spread': 0, 'shadow-offset-y': 6,
        'shadow-color': 'rgba(0,0,0,0.2)', 'text-guard': 0.75,
        'veil': 0,
    }},
    {id: 'glass', mode: 'static', style: {
        // Light frosted glass: medium blur, a white veil, a bright border.
        'blur-radius': 28, 'brightness': 1.05, 'saturation': 1.25,
        'tint-color': 'rgb(255,255,255)', 'tint-opacity': 0.14, 'noise': 0.02,
        'border': true, 'border-color': 'rgba(255,255,255,0.28)', 'text-guard': 0.8,
        'veil': 0.2,
    }},
    {id: 'simple', mode: 'dynamic', style: {
        // Just the blur: what is behind (windows too, in the dynamic mode),
        // blurred and only slightly dimmed, so it stays clearly visible. No
        // tint, grain, border, shadow, liquid or text guard.
        'blur-radius': 15, 'brightness': 0.85, 'shadow': false, 'text-guard': 0.8,
        'veil': 0.25,
    }},
    {id: 'acrylic', mode: 'static', style: {
        // Strong blur, a gray tint and a visible grain.
        'blur-radius': 45, 'brightness': 0.9, 'saturation': 1.1,
        'tint-color': 'rgb(32,32,40)', 'tint-opacity': 0.45, 'noise': 0.08,
        'border': true, 'border-color': 'rgba(255,255,255,0.12)', 'text-guard': 0.8,
        'veil': 0.3,
    }},
    {id: 'dark', mode: 'static', style: {
        // Dark frosted glass (Aero Blur's first look).
        'blur-radius': 40, 'brightness': 0.75, 'tint-color': 'rgb(16,18,26)', 'tint-opacity': 0.25,
        'noise': 0.04, 'shadow-softness': 30, 'shadow-spread': 0, 'shadow-offset-y': 5,
        'shadow-color': 'rgba(0,0,0,0.24)',
        'text-guard': 0.8,
        'veil': 0.3,
    }},
    {id: 'mist', mode: 'static', style: {
        // Bright, very blurred and milky.
        'blur-radius': 70, 'brightness': 1.1, 'tint-color': 'rgb(235,238,245)', 'tint-opacity': 0.35,
        'tint-blend': 'screen', 'noise': 0.06, 'text-guard': 0.8,
        'veil': 0.2,
    }},
]);

export const lookStyle = look => cleanStyle({...BASE, ...look.style});

/** Where a look can go, and which elements that means. */
// An open app folder is a popup over the app grid: it takes the popups'
// style (and its grid tiles with it), not the screens' one.
const POPUP_LIKE = ['app-folders'];

export const TARGETS = Object.freeze({
    popups: [...ELEMENTS.filter(e => e.group === 'popups').map(e => e.id), ...POPUP_LIKE],
    dock: ['dash'],
    bars: ['panel', 'window-list', 'keyboard'],
    screens: ELEMENTS.filter(e => e.group === 'screens' && !POPUP_LIKE.includes(e.id)).map(e => e.id),
    all: ELEMENTS.map(e => e.id),
});

export const lookPresetId = look => `look-${look.id}`;

/**
 * The mode that suits a target: popups blur what is really behind them
 * (dynamic); bars and docks use the light cached wallpaper blur (static);
 * screens only have the static mode.
 */
export function recommendedMode(target) {
    return target === 'popups' || target === 'all' ? 'dynamic' : 'static';
}

/**
 * Applies a look to a target.
 *
 * @param {Gio.Settings} settings
 * @param {object} look - one of LOOKS
 * @param {string} name - the look's (translated) name, used for its preset
 * @param {string} target - a key of TARGETS
 * @param {string} mode - 'static' or 'dynamic'
 */
export function applyLook(settings, look, name, target, mode) {
    const id = lookPresetId(look);
    const presets = readPresets(settings).filter(p => p.id !== id);
    presets.push({id, name, style: lookStyle(look)});
    writePresets(settings, presets);
    for (const element of TARGETS[target] ?? []) {
        const info = ELEMENTS.find(e => e.id === element);
        settings.set_string(`${element}-preset`, id);
        settings.set_boolean(`${element}-custom`, false);
        if (!info?.dynamic)
            continue;
        // An open app folder always blurs the grid behind it (it shows over
        // the app grid, never over the bare wallpaper).
        const elementMode = info.preferDynamic ? 'dynamic'
            : target === 'all' && info.group !== 'popups' ? 'static' : mode;
        settings.set_string(`${element}-mode`, elementMode);
    }
}

/**
 * Which look a target uses now: a look id, 'mixed' or '' (global values).
 *
 * @param {Gio.Settings} settings
 * @param {string} target
 * @returns {string}
 */
export function currentLook(settings, target) {
    const ids = new Set((TARGETS[target] ?? []).map(e => settings.get_string(`${e}-preset`)));
    if (ids.size !== 1)
        return 'mixed';
    const [only] = ids;
    return only.startsWith('look-') ? only.slice(5) : only ? 'custom' : '';
}
