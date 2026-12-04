// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/generalPage.js — "General" page: the global glass style and the
// button that restores every default.

import Adw from 'gi://Adw';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {readGlobalStyle, resolveOptions} from '../lib/style.js';
import {previewGroup} from './previewControls.js';
import {GlobalStore, addStyleGroups} from './widgets.js';

function confirmReset(window, settings) {
    const dialog = new Adw.AlertDialog({
        heading: _('Restore defaults?'),
        body: _('Every Aero Blur setting goes back to its default value, including each element, the custom styles and the presets.'),
        close_response: 'cancel',
        default_response: 'cancel',
    });
    dialog.add_response('cancel', _('Cancel'));
    dialog.add_response('reset', _('Restore'));
    dialog.set_response_appearance('reset', Adw.ResponseAppearance.DESTRUCTIVE);
    dialog.connect('response', (_dialog, response) => {
        if (response !== 'reset')
            return;
        for (const key of settings.settings_schema.list_keys())
            settings.reset(key);
    });
    dialog.present(window);
}

/**
 * @param {object} params
 * @param {Adw.PreferencesWindow} params.window
 * @param {Gio.Settings} params.settings
 * @param {Array<function()>} params.cleanups
 * @returns {Adw.PreferencesPage}
 */
export function buildGeneralPage({window, settings, cleanups}) {
    const page = new Adw.PreferencesPage({
        title: _('Appearance'),
        icon_name: 'applications-graphics-symbolic',
    });

    page.add(previewGroup({
        settings,
        cleanups,
        style: () => readGlobalStyle(settings),
        options: element => resolveOptions(settings, element),
    }));

    addStyleGroups({
        page,
        store: new GlobalStore(settings),
        settings,
        cleanups,
        description: _('Used by every element without a preset or a custom style. In the static mode the blur is made once and kept in a cache; it is only made again when the wallpaper, a monitor, the scale or a setting changes.'),
    });

    const restore = new Adw.PreferencesGroup();
    const button = new Adw.ButtonRow({
        title: _('Restore defaults'),
        start_icon_name: 'edit-undo-symbolic',
    });
    button.add_css_class('destructive-action');
    button.connect('activated', () => confirmReset(window, settings));
    restore.add(button);
    page.add(restore);

    return page;
}
