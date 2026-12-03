// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs.js — the preferences window (GTK 4 + libadwaita). It runs in its own
// process, outside GNOME Shell. One page per file in prefs/.

import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {buildAboutPage} from './prefs/aboutPage.js';
import {keepTabsAtBottom} from './prefs/bottomTabs.js';
import {buildElementsPage} from './prefs/elementsPage.js';
import {buildGeneralPage} from './prefs/generalPage.js';
import {buildPresetsPage} from './prefs/presetsPage.js';

/**
 * Data shown on the About page. Only features that really work are listed.
 *
 * @param {object} metadata
 * @param {string} path
 * @returns {object}
 */
function aboutInfo(metadata, path) {
    const repoUrl = metadata.url ?? 'https://github.com/bispov19/aero-blur';
    return {
        name: 'Aero Blur',
        description: _('Frosted glass for GNOME Shell: static and light by default, dynamic and liquid when you want.'),
        version: metadata['version-name'] ?? String(metadata.version ?? '?'),
        license: 'GPL-3.0-or-later',
        copyright: 'Copyright © 2026 ViniB19',
        repoUrl,
        licenseUrl: `${repoUrl}/blob/main/LICENSE`,
        logoPath: GLib.build_filenamev([path, 'icons', 'aero-blur-logo.svg']),
        author: {name: 'ViniB19', role: _('Web Developer · Author and maintainer')},
        features: [
            _('Top bar, dash, docks and window list'),
            _('Popups, notifications, OSD, switchers and dialogs'),
            _('Overview, app folders, lock screen and screenshot tool'),
            _('Static (cached) and dynamic modes'),
            _('Rounded corners without leaks in both modes'),
            _('Liquid glass, pixelation, noise, tint and shadow'),
            _('Presets and per-element styles'),
            _('Dash to Dock and Dash to Panel'),
        ],
    };
}

export default class AeroBlurPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const cleanups = [];

        const display = Gdk.Display.get_default();
        Gtk.IconTheme.get_for_display(display).add_search_path(
            GLib.build_filenamev([this.path, 'icons']));

        const css = new Gtk.CssProvider();
        css.load_from_file(Gio.File.new_for_path(GLib.build_filenamev([this.path, 'prefs.css'])));
        Gtk.StyleContext.add_provider_for_display(display, css,
            Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);

        window.title = 'Aero Blur';
        window.set_default_size(760, 820);
        window.add(buildGeneralPage({window, settings, cleanups}));
        window.add(buildElementsPage({window, settings, cleanups}));
        window.add(buildPresetsPage({window, settings, cleanups}));
        window.add(buildAboutPage({window, info: aboutInfo(this.metadata, this.path)}));
        keepTabsAtBottom(window);

        window.connect('close-request', () => {
            cleanups.forEach(cleanup => cleanup());
            cleanups.length = 0;
            Gtk.StyleContext.remove_provider_for_display(display, css);
            return false;
        });
    }
}
