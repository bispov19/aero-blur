// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/elementsPage.js — "Elements" page: one group per element of the
// Shell, with its on/off switch and an optional style of its own.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {ElementStore, addStyleRows} from './widgets.js';

function elementGroup({settings, cleanups, id, title, description}) {
    const group = new Adw.PreferencesGroup({title, description});

    const enabled = new Adw.SwitchRow({title: _('Blur')});
    settings.bind(`${id}-enabled`, enabled, 'active', Gio.SettingsBindFlags.DEFAULT);
    group.add(enabled);

    const custom = new Adw.ExpanderRow({
        title: _('Custom style'),
        subtitle: _('Off: uses the values of the General page'),
        show_enable_switch: true,
    });
    settings.bind(`${id}-custom`, custom, 'enable-expansion', Gio.SettingsBindFlags.DEFAULT);
    settings.bind(`${id}-enabled`, custom, 'sensitive', Gio.SettingsBindFlags.GET);
    addStyleRows({
        add: row => custom.add_row(row),
        store: new ElementStore(settings, id),
        settings,
        cleanups,
    });

    const reset = new Adw.ButtonRow({
        title: _('Copy the General values'),
        start_icon_name: 'edit-undo-symbolic',
    });
    reset.connect('activated', () =>
        settings.set_value(`${id}-style`, new GLib.Variant('a{sv}', {})));
    custom.add_row(reset);
    group.add(custom);

    return group;
}

/**
 * @param {object} params
 * @param {Gio.Settings} params.settings
 * @param {Array<function()>} params.cleanups
 * @returns {Adw.PreferencesPage}
 */
export function buildElementsPage({settings, cleanups}) {
    const page = new Adw.PreferencesPage({
        title: _('Elements'),
        icon_name: 'view-grid-symbolic',
    });

    page.add(elementGroup({
        settings, cleanups,
        id: 'panel',
        title: _('Top bar'),
        description: _('The bar at the top of the primary monitor.'),
    }));

    return page;
}
