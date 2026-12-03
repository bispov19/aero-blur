// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/elementsPage.js — "Elements" page: each element of the Shell with
// its switch, mode, corner radius, preset, picture and custom style.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {ELEMENTS, readPresets} from '../lib/style.js';
import {ElementStore, addStyleRows} from './widgets.js';

export function elementNames() {
    return {
        'panel': [_('Top bar'), _('Also the bars of Dash to Panel')],
        'dash': [_('Dash and docks'), _('The Overview dash and docks such as Dash to Dock')],
        'window-list': [_('Window list'), _('The bottom bar of GNOME’s Window List extension')],
        'quick-settings': [_('Quick settings'), ''],
        'calendar': [_('Calendar'), _('The date and notifications menu')],
        'panel-menus': [_('Top bar menus'), _('Other menus opened from the top bar')],
        'menus': [_('Other Shell menus'), _('For example the right-click menus of the dash and the desktop')],
        'notifications': [_('Notification banners'), ''],
        'osd': [_('On-screen displays'), _('Volume, brightness and similar')],
        'switchers': [_('Alt+Tab switchers'), _('Applications and windows switchers')],
        'workspace-switcher': [_('Workspace switcher'), ''],
        'dialogs': [_('Dialogs'), _('Shell dialogs, such as log out and passwords')],
        'overview': [_('Overview background'), ''],
        'app-folders': [_('App folders'), ''],
        'lockscreen': [_('Lock screen'), ''],
        'screenshot': [_('Screenshot tool'), ''],
    };
}

function groupTitles() {
    return {
        bars: [_('Bars and docks'), ''],
        popups: [_('Popups'), _('They get glass when they open; a closed popup costs nothing.')],
        screens: [_('Screens'), ''],
    };
}

function modeRow(settings, id) {
    const row = new Adw.ComboRow({
        title: _('Mode'),
        model: Gtk.StringList.new([_('Static (light)'), _('Dynamic')]),
    });
    const sync = () => {
        row.subtitle = row.selected === 1
            ? _('Follows what is behind. Uses more GPU while things behind change.')
            : _('The blurred wallpaper, made once and cached.');
    };
    row.selected = settings.get_string(`${id}-mode`) === 'dynamic' ? 1 : 0;
    sync();
    row.connect('notify::selected', () => {
        settings.set_string(`${id}-mode`, row.selected === 1 ? 'dynamic' : 'static');
        sync();
    });
    return row;
}

function radiusRow(settings, id) {
    const row = new Adw.SpinRow({
        title: _('Corner radius'),
        adjustment: new Gtk.Adjustment({lower: 0, upper: 200, step_increment: 1, page_increment: 10}),
    });
    settings.bind(`${id}-radius`, row, 'value', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

function presetRow(settings, id, cleanups) {
    const row = new Adw.ComboRow({title: _('Preset')});
    let ids = [];
    let updating = false;
    const rebuild = () => {
        const presets = readPresets(settings);
        ids = ['', ...presets.map(p => p.id)];
        updating = true;
        row.model = Gtk.StringList.new([_('Global values'), ...presets.map(p => p.name)]);
        row.selected = Math.max(0, ids.indexOf(settings.get_string(`${id}-preset`)));
        updating = false;
    };
    rebuild();
    row.connect('notify::selected', () => {
        if (!updating)
            settings.set_string(`${id}-preset`, ids[row.selected] ?? '');
    });
    const handler = settings.connect('changed', (_s, key) => {
        if (key === 'presets' || key === `${id}-preset`)
            rebuild();
    });
    cleanups.push(() => settings.disconnect(handler));
    return row;
}

function imageRow(window, settings, id, cleanups) {
    const row = new Adw.ActionRow({title: _('Background picture'), use_markup: false});
    const sync = () => {
        const path = settings.get_string(`${id}-image`);
        row.subtitle = path ? GLib.path_get_basename(path) : _('None: the wallpaper is used');
        clear.sensitive = Boolean(path);
    };
    const choose = new Gtk.Button({icon_name: 'document-open-symbolic', valign: Gtk.Align.CENTER,
        tooltip_text: _('Choose a picture')});
    const clear = new Gtk.Button({icon_name: 'edit-clear-symbolic', valign: Gtk.Align.CENTER,
        tooltip_text: _('Use the wallpaper')});
    choose.add_css_class('flat');
    clear.add_css_class('flat');
    row.add_suffix(choose);
    row.add_suffix(clear);

    choose.connect('clicked', () => {
        const filter = new Gtk.FileFilter({name: _('Pictures')});
        filter.add_mime_type('image/*');
        const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
        filters.append(filter);
        const dialog = new Gtk.FileDialog({title: _('Choose a picture'), filters});
        dialog.open(window, null, (_dialog, result) => {
            try {
                const file = dialog.open_finish(result);
                if (file?.get_path())
                    settings.set_string(`${id}-image`, file.get_path());
            } catch {
                // Cancelled.
            }
        });
    });
    clear.connect('clicked', () => settings.set_string(`${id}-image`, ''));
    const handler = settings.connect(`changed::${id}-image`, sync);
    cleanups.push(() => settings.disconnect(handler));
    sync();
    return row;
}

function customRow(settings, id, cleanups) {
    const expander = new Adw.ExpanderRow({
        title: _('Custom style'),
        subtitle: _('Off: uses the preset or the global values'),
        show_enable_switch: true,
    });
    settings.bind(`${id}-custom`, expander, 'enable-expansion', Gio.SettingsBindFlags.DEFAULT);

    // Built on first opening: sixteen elements times every control would make
    // the window slow to open.
    let built = false;
    const build = () => {
        if (built || !expander.expanded)
            return;
        built = true;
        addStyleRows({expander, store: new ElementStore(settings, id), settings, cleanups});
        const reset = new Adw.ButtonRow({
            title: _('Copy the global values'),
            start_icon_name: 'edit-undo-symbolic',
        });
        reset.connect('activated', () =>
            settings.set_value(`${id}-style`, new GLib.Variant('a{sv}', {})));
        expander.add_row(reset);
    };
    expander.connect('notify::expanded', build);
    return expander;
}

function elementRow({window, settings, cleanups, info, name, description}) {
    const {id} = info;
    const expander = new Adw.ExpanderRow({title: name, subtitle: description, show_enable_switch: true});
    settings.bind(`${id}-enabled`, expander, 'enable-expansion', Gio.SettingsBindFlags.DEFAULT);

    if (info.dynamic)
        expander.add_row(modeRow(settings, id));
    expander.add_row(radiusRow(settings, id));
    expander.add_row(presetRow(settings, id, cleanups));
    if (info.image)
        expander.add_row(imageRow(window, settings, id, cleanups));
    expander.add_row(customRow(settings, id, cleanups));
    return expander;
}

/**
 * @param {object} params
 * @param {Adw.PreferencesWindow} params.window
 * @param {Gio.Settings} params.settings
 * @param {Array<function()>} params.cleanups
 * @returns {Adw.PreferencesPage}
 */
export function buildElementsPage({window, settings, cleanups}) {
    const page = new Adw.PreferencesPage({
        title: _('Elements'),
        icon_name: 'view-grid-symbolic',
    });
    const names = elementNames();
    const titles = groupTitles();
    for (const group of ['bars', 'popups', 'screens']) {
        const [title, description] = titles[group];
        const prefsGroup = new Adw.PreferencesGroup({title, description});
        for (const info of ELEMENTS.filter(e => e.group === group)) {
            const [name, subtitle] = names[info.id];
            prefsGroup.add(elementRow({window, settings, cleanups, info, name, description: subtitle}));
        }
        page.add(prefsGroup);
    }
    return page;
}
