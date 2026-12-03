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
        description: _('Light, static frosted glass for GNOME Shell.'),
        version: metadata['version-name'] ?? String(metadata.version ?? '?'),
        license: 'GPL-3.0-or-later',
        copyright: 'Copyright © 2026 ViniB19',
        repoUrl,
        licenseUrl: `${repoUrl}/blob/main/LICENSE`,
        logoPath: GLib.build_filenamev([path, 'icons', 'aero-blur-logo.svg']),
        author: {name: 'ViniB19', role: _('Web Developer · Author and maintainer')},
        features: [
            _('Static blur on the top bar'),
            _('Blurred once and kept in a cache'),
            _('No timers and no redraw every frame'),
            _('Brightness, noise, tint and opacity'),
            _('Global or per-element style'),
            _('Multiple monitors and fractional scaling'),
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
        window.set_default_size(720, 760);
        window.add(buildGeneralPage({window, settings, cleanups}));
        window.add(buildElementsPage({settings, cleanups}));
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
