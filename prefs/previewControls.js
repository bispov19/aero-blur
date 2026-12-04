// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/previewControls.js — a live preview with buttons to try things on
// it: which element is shown, static or dynamic, light or dark text. It
// redraws whenever a setting changes.

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {GlassPreview} from './preview.js';

// Which element's corner radius a preview shape borrows.
export const SHAPE_ELEMENT = {
    popup: 'quick-settings', bar: 'panel', dock: 'dash', card: 'notifications',
    pill: 'osd', screen: 'overview',
};

function toggleGroup(items, active, onChange) {
    const box = new Gtk.Box({css_classes: ['linked'], halign: Gtk.Align.CENTER});
    let first = null;
    for (const [value, label, icon] of items) {
        const button = new Gtk.ToggleButton({tooltip_text: label});
        if (icon)
            button.icon_name = icon;
        else
            button.label = label;
        if (first)
            button.group = first;
        else
            first = button;
        button.active = value === active;
        button.connect('toggled', () => {
            if (button.active)
                onChange(value);
        });
        box.append(button);
    }
    return box;
}

/**
 * @param {object} params
 * @param {Gio.Settings} params.settings
 * @param {function(): object} params.style - the style to show
 * @param {function(string): object} params.options - options for an element id
 * @param {Array<function()>} params.cleanups
 * @param {boolean} [params.shapes] - show the element buttons
 * @param {string} [params.shape]
 * @returns {Adw.PreferencesGroup}
 */
export function previewGroup({settings, style, options, cleanups, shapes = true, shape = 'popup'}) {
    const group = new Adw.PreferencesGroup();
    const preview = new GlassPreview({shape, height: 230});
    const state = {shape, mode: 'static', dark: true};

    const refresh = () => {
        const element = SHAPE_ELEMENT[state.shape];
        preview.shape = state.shape;
        preview.dark = state.dark;
        const shown = {...style()};
        if (['bar', 'screen'].includes(state.shape))
            shown.shadow = false;
        preview.update(shown, {...options(element), mode: state.mode});
    };

    const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 10});
    box.append(preview);
    const bar = new Gtk.Box({spacing: 12, halign: Gtk.Align.CENTER, margin_bottom: 6});
    if (shapes) {
        bar.append(toggleGroup([
            ['popup', _('Popup'), 'view-paged-symbolic'],
            ['bar', _('Top bar'), 'view-continuous-symbolic'],
            ['dock', _('Dock'), 'view-app-grid-symbolic'],
            ['card', _('Notification'), 'preferences-system-notifications-symbolic'],
            ['pill', _('On-screen display'), 'audio-volume-high-symbolic'],
            ['screen', _('Whole screen'), 'view-fullscreen-symbolic'],
        ], state.shape, value => {
            state.shape = value;
            refresh();
        }));
    }
    bar.append(toggleGroup([
        ['static', _('Static')],
        ['dynamic', _('Dynamic')],
    ], state.mode, value => {
        state.mode = value;
        refresh();
    }));
    bar.append(toggleGroup([
        [true, _('Light text'), 'weather-clear-night-symbolic'],
        [false, _('Dark text'), 'weather-clear-symbolic'],
    ], state.dark, value => {
        state.dark = value;
        refresh();
    }));
    box.append(bar);
    box.append(new Gtk.Label({
        label: _('A preview drawn by GTK: close to the Shell, not identical. In the dynamic mode the window behind is blurred into the glass.'),
        css_classes: ['dim-label', 'caption'],
        wrap: true,
        justify: Gtk.Justification.CENTER,
    }));
    group.add(box);

    refresh();
    const handler = settings.connect('changed', refresh);
    cleanups.push(() => settings.disconnect(handler));
    return group;
}
