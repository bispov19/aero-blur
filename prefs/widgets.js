// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/widgets.js — the style controls, shared by the General page, each
// preset and each element's "custom style" section.
//
// The controls read and write through a "store", so the same rows work for
// the global keys, a preset and an element's overrides.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {
    STYLE_KEYS, readGlobalStyle, readOverrides, readPresets, writeOverride, writePresets,
} from '../lib/style.js';

/** Reads and writes the global style keys. */
export class GlobalStore {
    constructor(settings) {
        this._settings = settings;
    }

    get(key) {
        return this._settings.get_value(key).unpack();
    }

    set(key, value) {
        this._settings.set_value(key, new GLib.Variant(STYLE_KEYS[key], value));
    }

    isRelevant(changedKey) {
        return changedKey in STYLE_KEYS;
    }
}

/** An element's overrides; values never customized show the global ones. */
export class ElementStore {
    constructor(settings, element) {
        this._settings = settings;
        this._element = element;
    }

    get(key) {
        const overrides = readOverrides(this._settings, this._element);
        return key in overrides ? overrides[key] : readGlobalStyle(this._settings)[key];
    }

    set(key, value) {
        writeOverride(this._settings, this._element, key, value);
    }

    isRelevant(changedKey) {
        return changedKey in STYLE_KEYS || changedKey === `${this._element}-style`;
    }
}

/** One preset; values it does not set show the global ones. */
export class PresetStore {
    constructor(settings, id) {
        this._settings = settings;
        this._id = id;
    }

    get(key) {
        const preset = readPresets(this._settings).find(p => p.id === this._id);
        return preset && key in preset.style ? preset.style[key] : readGlobalStyle(this._settings)[key];
    }

    set(key, value) {
        const presets = readPresets(this._settings);
        const preset = presets.find(p => p.id === this._id);
        if (!preset)
            return;
        preset.style[key] = value;
        writePresets(this._settings, presets);
    }

    isRelevant(changedKey) {
        return changedKey in STYLE_KEYS || changedKey === 'presets';
    }
}

function sliderRow({title, subtitle, min, max, step, digits = 0, percent = false, store, key}) {
    const factor = percent ? 100 : 1;
    const scale = new Gtk.Scale({
        adjustment: new Gtk.Adjustment({
            lower: min * factor, upper: max * factor,
            step_increment: step * factor, page_increment: step * factor * 10,
        }),
        digits,
        draw_value: true,
        value_pos: Gtk.PositionType.RIGHT,
        hexpand: true,
        width_request: 220,
        valign: Gtk.Align.CENTER,
    });
    if (percent)
        scale.set_format_value_func((_scale, value) => `${Math.round(value)} %`);

    const row = new Adw.ActionRow({title, subtitle: subtitle ?? '', use_markup: false});
    row.add_suffix(scale);

    let updating = false;
    const load = () => {
        updating = true;
        scale.set_value(store.get(key) * factor);
        updating = false;
    };
    scale.connect('value-changed', () => {
        if (updating)
            return;
        const value = scale.get_value() / factor;
        store.set(key, STYLE_KEYS[key] === 'i' ? Math.round(value) : value);
    });
    load();
    return {row, load};
}

function switchRow({title, subtitle, store, key}) {
    const row = new Adw.SwitchRow({title, subtitle: subtitle ?? '', use_markup: false});
    let updating = false;
    const load = () => {
        updating = true;
        row.active = store.get(key);
        updating = false;
    };
    row.connect('notify::active', () => {
        if (!updating)
            store.set(key, row.active);
    });
    load();
    return {row, load};
}

function colorRow({title, subtitle, store, key, alpha = false}) {
    const button = new Gtk.ColorDialogButton({
        dialog: new Gtk.ColorDialog({with_alpha: alpha}),
        valign: Gtk.Align.CENTER,
    });
    const row = new Adw.ActionRow({title, subtitle: subtitle ?? '', use_markup: false});
    row.add_suffix(button);
    row.activatable_widget = button;

    let updating = false;
    const load = () => {
        const rgba = new Gdk.RGBA();
        if (!rgba.parse(store.get(key)))
            rgba.parse('black');
        updating = true;
        button.rgba = rgba;
        updating = false;
    };
    button.connect('notify::rgba', () => {
        if (!updating)
            store.set(key, button.rgba.to_string());
    });
    load();
    return {row, load};
}

/**
 * The style controls, in sections. Each section is [title, controls].
 *
 * @param {object} store
 * @returns {Array<[string, Array<{row: Gtk.Widget, load: function()}>]>}
 */
function styleSections(store) {
    return [
        [_('Glass'), [
            sliderRow({title: _('Blur intensity'), min: 0, max: 100, step: 1, store, key: 'blur-radius'}),
            sliderRow({
                title: _('Brightness'), subtitle: _('Of the blurred background'),
                min: 0, max: 1, step: 0.01, percent: true, store, key: 'brightness',
            }),
            sliderRow({
                title: _('Noise'), subtitle: _('A fine grain that avoids color banding'),
                min: 0, max: 0.5, step: 0.01, percent: true, store, key: 'noise',
            }),
            colorRow({title: _('Tint color'), store, key: 'tint-color'}),
            sliderRow({
                title: _('Tint strength'), min: 0, max: 1, step: 0.01, percent: true,
                store, key: 'tint-opacity',
            }),
            sliderRow({
                title: _('Glass opacity'),
                subtitle: _('Lower values let more of what is behind show through sharp'),
                min: 0, max: 1, step: 0.01, percent: true, store, key: 'opacity',
            }),
            sliderRow({
                title: _('Pixelation'), subtitle: _('Size of the pixels; 0 turns it off'),
                min: 0, max: 32, step: 1, store, key: 'pixelate',
            }),
        ]],
        [_('Liquid glass'), [
            switchRow({
                title: _('Liquid glass'),
                subtitle: _('Refraction at the edges and a specular rim. Uses more GPU.'),
                store, key: 'liquid-glass',
            }),
            sliderRow({
                title: _('Intensity'), min: 0, max: 1, step: 0.01, percent: true,
                store, key: 'liquid-intensity',
            }),
        ]],
        [_('Border'), [
            switchRow({title: _('Thin light border'), store, key: 'border'}),
            colorRow({title: _('Border color'), store, key: 'border-color', alpha: true}),
        ]],
        [_('Shadow'), [
            switchRow({
                title: _('Shadow'), subtitle: _('Only on floating glass, such as popups and the dash'),
                store, key: 'shadow',
            }),
            sliderRow({title: _('Softness'), min: 0, max: 400, step: 1, store, key: 'shadow-softness'}),
            sliderRow({title: _('Spread'), min: 0, max: 200, step: 1, store, key: 'shadow-spread'}),
            sliderRow({title: _('Vertical offset'), min: -200, max: 200, step: 1, store, key: 'shadow-offset-y'}),
            colorRow({title: _('Shadow color'), store, key: 'shadow-color', alpha: true}),
        ]],
    ];
}

function watch(settings, store, controls, cleanups) {
    const id = settings.connect('changed', (_settings, key) => {
        if (store.isRelevant(key))
            controls.forEach(c => c.load());
    });
    cleanups.push(() => settings.disconnect(id));
}

/**
 * Adds the style controls as preference groups to a page.
 *
 * @param {object} params
 * @param {Adw.PreferencesPage} params.page
 * @param {object} params.store
 * @param {Gio.Settings} params.settings
 * @param {Array<function()>} params.cleanups - receives the disconnect calls
 * @param {string} [params.description] - shown on the first group
 */
export function addStyleGroups({page, store, settings, cleanups, description}) {
    const controls = [];
    styleSections(store).forEach(([title, rows], index) => {
        const group = new Adw.PreferencesGroup({title});
        if (index === 0 && description)
            group.description = description;
        for (const control of rows) {
            group.add(control.row);
            controls.push(control);
        }
        page.add(group);
    });
    watch(settings, store, controls, cleanups);
}

/**
 * Adds the style controls as rows of an expander (one row per control, with
 * small section labels between them).
 *
 * @param {object} params
 * @param {Adw.ExpanderRow} params.expander
 * @param {object} params.store
 * @param {Gio.Settings} params.settings
 * @param {Array<function()>} params.cleanups
 */
export function addStyleRows({expander, store, settings, cleanups}) {
    const controls = [];
    for (const [title, rows] of styleSections(store)) {
        const header = new Gtk.Label({
            label: title,
            xalign: 0,
            css_classes: ['heading', 'aero-section'],
        });
        expander.add_row(new Gtk.ListBoxRow({child: header, activatable: false, selectable: false}));
        for (const control of rows) {
            expander.add_row(control.row);
            controls.push(control);
        }
    }
    watch(settings, store, controls, cleanups);
}
