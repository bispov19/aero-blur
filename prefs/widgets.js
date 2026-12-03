// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/widgets.js — the style controls (sliders and color), shared by the
// global page and by each element's "custom style" section.
//
// The controls read and write through a "store", so the same rows work for
// the global keys and for an element's overrides dictionary.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {STYLE_KEYS, readGlobalStyle, readOverrides, writeOverride} from '../lib/style.js';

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

/**
 * Reads and writes one element's overrides. A value that was never
 * customized shows the global value.
 */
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

function sliderRow({title, subtitle, min, max, step, digits, percent, store, key}) {
    const factor = percent ? 100 : 1;
    const scale = new Gtk.Scale({
        adjustment: new Gtk.Adjustment({lower: min * factor, upper: max * factor, step_increment: step * factor}),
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

function colorRow({title, subtitle, store, key}) {
    const button = new Gtk.ColorDialogButton({
        dialog: new Gtk.ColorDialog({with_alpha: false}),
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
 * Adds the style rows to a container (a group or an expander row) and keeps
 * them in sync with the settings.
 *
 * @param {object} params
 * @param {function(Gtk.Widget)} params.add - adds one row to the container
 * @param {GlobalStore|ElementStore} params.store
 * @param {Gio.Settings} params.settings
 * @param {Array<function()>} params.cleanups - receives the disconnect calls
 */
export function addStyleRows({add, store, settings, cleanups}) {
    const controls = [
        sliderRow({
            title: _('Blur intensity'),
            min: 0, max: 100, step: 1, digits: 0,
            store, key: 'blur-radius',
        }),
        sliderRow({
            title: _('Brightness'),
            subtitle: _('Of the blurred wallpaper'),
            min: 0, max: 1, step: 0.01, digits: 0, percent: true,
            store, key: 'brightness',
        }),
        sliderRow({
            title: _('Noise'),
            subtitle: _('A fine grain that avoids color banding'),
            min: 0, max: 0.5, step: 0.01, digits: 0, percent: true,
            store, key: 'noise',
        }),
        colorRow({
            title: _('Tint color'),
            store, key: 'tint-color',
        }),
        sliderRow({
            title: _('Tint strength'),
            min: 0, max: 1, step: 0.01, digits: 0, percent: true,
            store, key: 'tint-opacity',
        }),
        sliderRow({
            title: _('Glass opacity'),
            subtitle: _('Lower values let more of the sharp wallpaper show through'),
            min: 0, max: 1, step: 0.01, digits: 0, percent: true,
            store, key: 'opacity',
        }),
    ];
    for (const {row} of controls)
        add(row);

    const id = settings.connect('changed', (_settings, key) => {
        if (store.isRelevant(key))
            controls.forEach(c => c.load());
    });
    cleanups.push(() => settings.disconnect(id));
}
