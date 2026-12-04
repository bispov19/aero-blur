// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/looks.js — the ready-made styles ("looks") and where they can go.
//
// A look is a complete style: every value of the glass, including how much
// it protects the readability of the Shell's text, so that picking "Liquid
// Glass" really gives a clear liquid glass, and "Simple blur" really gives a
// plain blur. Each look also says which mode suits it best.
//
// Applying a look to a target (popups, dock, bars, screens or everything)
// saves the look as a preset (so it can still be tuned on the Presets page),
// points the target's elements at it, turns their custom styles off and sets
// their mode.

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
    'shadow': true, 'shadow-softness': 160, 'shadow-spread': 10, 'shadow-offset-y': 20,
    'shadow-color': 'rgba(0,0,0,0.35)', 'text-guard': 0.45,
};

/**
 * The looks. Names and descriptions are given by the caller (translated in
 * the preferences); here they are only identified.
 */
export const LOOKS = Object.freeze([
    {id: 'liquid', mode: 'dynamic', style: {
        // Clear and bright: little blur, natural colors, a light white veil,
        // the edge bends like a lens, light on the rim, a sharp highlight, a
        // thin bright border and a light shadow. Protects the text only a
        // little.
        'blur-radius': 10, 'brightness': 1.03, 'saturation': 1.2,
        'tint-color': 'rgb(255,255,255)', 'tint-opacity': 0.1,
        'liquid-glass': true, 'liquid-intensity': 0.9, 'liquid-bezel': 30, 'liquid-curve': 2.2,
        'liquid-thickness': 0.12, 'liquid-glare': 0.85, 'liquid-glare-width': 1.2,
        'liquid-specular': 0.7, 'liquid-edge-shadow': 0.15, 'liquid-edge-glow': 0.25,
        'liquid-dispersion': 0.25, 'liquid-sheen': 0.2,
        'border': true, 'border-color': 'rgba(255,255,255,0.35)',
        'shadow-softness': 120, 'shadow-spread': 0, 'shadow-offset-y': 18,
        'shadow-color': 'rgba(0,0,0,0.28)', 'text-guard': 0.3,
    }},
    {id: 'glass', mode: 'static', style: {
        // Light frosted glass: medium blur, a white veil, a bright border.
        'blur-radius': 28, 'brightness': 1.05, 'saturation': 1.25,
        'tint-color': 'rgb(255,255,255)', 'tint-opacity': 0.14, 'noise': 0.02,
        'border': true, 'border-color': 'rgba(255,255,255,0.28)', 'text-guard': 0.45,
    }},
    {id: 'simple', mode: 'dynamic', style: {
        // Just the blur: what is behind (windows too, in the dynamic mode),
        // blurred and only slightly dimmed, so it stays clearly visible. No
        // tint, grain, border, shadow, liquid or text guard.
        'blur-radius': 30, 'brightness': 0.85, 'shadow': false, 'text-guard': 0,
    }},
    {id: 'acrylic', mode: 'static', style: {
        // Strong blur, a gray tint and a visible grain.
        'blur-radius': 45, 'brightness': 0.9, 'saturation': 1.1,
        'tint-color': 'rgb(32,32,40)', 'tint-opacity': 0.45, 'noise': 0.08,
        'border': true, 'border-color': 'rgba(255,255,255,0.12)', 'text-guard': 0.5,
    }},
    {id: 'dark', mode: 'static', style: {
        // Dark frosted glass (Aero Blur's first look).
        'blur-radius': 40, 'brightness': 0.75, 'tint-color': 'rgb(16,18,26)', 'tint-opacity': 0.25,
        'noise': 0.04, 'shadow-softness': 200, 'shadow-spread': 20, 'shadow-color': 'rgba(0,0,0,0.45)',
        'text-guard': 0.5,
    }},
    {id: 'mist', mode: 'static', style: {
        // Bright, very blurred and milky.
        'blur-radius': 70, 'brightness': 1.1, 'tint-color': 'rgb(235,238,245)', 'tint-opacity': 0.35,
        'tint-blend': 'screen', 'noise': 0.06, 'text-guard': 0.6,
    }},
]);

export const lookStyle = look => cleanStyle({...BASE, ...look.style});

/** Where a look can go, and which elements that means. */
export const TARGETS = Object.freeze({
    popups: ELEMENTS.filter(e => e.group === 'popups').map(e => e.id),
    dock: ['dash'],
    bars: ['panel', 'window-list', 'keyboard'],
    screens: ELEMENTS.filter(e => e.group === 'screens').map(e => e.id),
    all: ELEMENTS.map(e => e.id),
});

export const lookPresetId = look => `look-${look.id}`;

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
        if (info?.dynamic)
            settings.set_string(`${element}-mode`, mode);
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
