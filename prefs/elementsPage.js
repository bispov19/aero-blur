// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/elementsPage.js — "Elements" page: each element of the Shell with a
// live preview, its switch, mode (picked from two preview cards), corners,
// preset, picture, its own options and its custom style.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {ELEMENTS, readPresets, resolveOptions, resolveStyle} from '../lib/style.js';
import {GlassPreview} from './preview.js';
import {ElementStore, addStyleRows} from './widgets.js';

export function elementNames() {
    return {
        'panel': [_('Top bar'), _('Also the bars of Dash to Panel')],
        'dash': [_('Dash and docks'), _('The Overview dash and docks such as Dash to Dock')],
        'window-list': [_('Window list'), _('The bottom bar of GNOME’s Window List extension')],
        'keyboard': [_('On-screen keyboard'), ''],
        'quick-settings': [_('Quick settings'), ''],
        'quick-settings-submenus': [_('Quick settings submenus'), _('Wi-Fi, Bluetooth and the other menus inside quick settings')],
        'calendar': [_('Calendar'), _('The date and notifications menu')],
        'calendar-messages': [_('Notifications in the calendar'), _('The notification cards listed in the calendar menu')],
        'panel-menus': [_('Top bar menus'), _('Other menus opened from the top bar')],
        'menus': [_('Other Shell menus'), _('For example the right-click menus of the dash and the desktop')],
        'notifications': [_('Notification banners'), ''],
        'osd': [_('On-screen displays'), _('Volume, brightness and similar')],
        'switchers': [_('Alt+Tab switchers'), _('Applications and windows switchers')],
        'workspace-switcher': [_('Workspace switcher'), ''],
        'dialogs': [_('Dialogs'), _('Shell dialogs, such as log out and passwords')],
        'candidates': [_('Input method candidates'), _('The word list of input methods such as Chinese or Japanese')],
        'resize-popup': [_('Window resize hint'), _('The size shown while resizing a terminal')],
        'overview': [_('Overview background'), ''],
        'app-folders': [_('App folders'), ''],
        'lockscreen': [_('Lock screen'), ''],
        'screenshot': [_('Screenshot tool'), ''],
        'coverflow': [_('Coverflow Alt-Tab background'), _('The wallpaper behind the Coverflow Alt-Tab extension')],
    };
}

function groupTitles() {
    return {
        bars: [_('Bars and docks'), ''],
        popups: [_('Popups'), _('They get glass when they open; a closed popup costs nothing.')],
        screens: [_('Screens'), ''],
    };
}

const scheme = () => (Adw.StyleManager.get_default().dark ? 'dark' : 'light');

/** Two clickable preview cards: static and dynamic. */
function modeCards(settings, id, info, cleanups) {
    const box = new Gtk.Box({spacing: 12, homogeneous: true, margin_top: 8, margin_bottom: 8,
        margin_start: 12, margin_end: 12});
    const cards = [];
    const make = (mode, title, caption) => {
        const preview = new GlassPreview({shape: info.shape, height: 110, can_target: false});
        const inner = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 6});
        inner.append(preview);
        inner.append(new Gtk.Label({label: title, css_classes: ['heading']}));
        inner.append(new Gtk.Label({label: caption, css_classes: ['dim-label', 'caption'],
            wrap: true, justify: Gtk.Justification.CENTER}));
        const button = new Gtk.ToggleButton({child: inner, css_classes: ['aero-mode-card']});
        if (cards.length)
            button.group = cards[0].button;
        button.connect('toggled', () => {
            if (button.active)
                settings.set_string(`${id}-mode`, mode);
        });
        cards.push({mode, button, preview});
        box.append(button);
    };
    make('static', _('Static'), _('The blurred wallpaper, made once and cached. Light.'));
    make('dynamic', _('Dynamic'), _('Blurs what is behind, windows too. Uses more CPU and GPU while things behind move.'));

    const refresh = () => {
        const style = resolveStyle(settings, id, scheme());
        const options = resolveOptions(settings, id);
        for (const {mode, button, preview} of cards) {
            preview.update(style, {...options, mode});
            button.active = settings.get_string(`${id}-mode`) === mode;
        }
    };
    refresh();
    const handler = settings.connect('changed', refresh);
    cleanups.push(() => settings.disconnect(handler));
    const row = new Gtk.ListBoxRow({child: box, activatable: false, selectable: false});
    return row;
}

function livePreview(settings, id, info, cleanups) {
    const preview = new GlassPreview({shape: info.shape, height: 150,
        margin_top: 8, margin_bottom: 8, margin_start: 12, margin_end: 12});
    const refresh = () => {
        preview.dark = scheme() === 'dark';
        preview.update(resolveStyle(settings, id, scheme()), resolveOptions(settings, id));
    };
    refresh();
    const handler = settings.connect('changed', refresh);
    cleanups.push(() => settings.disconnect(handler));
    return new Gtk.ListBoxRow({child: preview, activatable: false, selectable: false});
}

function stringCombo(settings, key, title, subtitle, values, labels) {
    const row = new Adw.ComboRow({title, subtitle: subtitle ?? '', model: Gtk.StringList.new(labels)});
    row.selected = Math.max(0, values.indexOf(settings.get_string(key)));
    row.connect('notify::selected', () => settings.set_string(key, values[row.selected] ?? values[0]));
    return row;
}

function spinRow(settings, key, title, subtitle, lower, upper) {
    const row = new Adw.SpinRow({
        title, subtitle: subtitle ?? '',
        adjustment: new Gtk.Adjustment({lower, upper, step_increment: 1, page_increment: 10}),
    });
    settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

function switchRow(settings, key, title, subtitle) {
    const row = new Adw.SwitchRow({title, subtitle: subtitle ?? ''});
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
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

function imageRows(window, settings, id, cleanups) {
    const row = new Adw.ActionRow({title: _('Background picture'), use_markup: false});
    const choose = new Gtk.Button({icon_name: 'document-open-symbolic', valign: Gtk.Align.CENTER,
        tooltip_text: _('Choose a picture')});
    const clear = new Gtk.Button({icon_name: 'edit-clear-symbolic', valign: Gtk.Align.CENTER,
        tooltip_text: _('Use the wallpaper')});
    choose.add_css_class('flat');
    clear.add_css_class('flat');
    row.add_suffix(choose);
    row.add_suffix(clear);
    const mode = stringCombo(settings, `${id}-image-mode`, _('Picture fit'), '',
        ['cover', 'stretch', 'tile'], [_('Cover'), _('Stretch'), _('Tile')]);
    const blend = new Adw.ActionRow({title: _('Picture strength'),
        subtitle: _('Lower values mix it with the blurred background')});
    const scale = new Gtk.Scale({
        adjustment: new Gtk.Adjustment({lower: 0, upper: 100, step_increment: 1}),
        draw_value: true, value_pos: Gtk.PositionType.RIGHT, hexpand: true, width_request: 200,
        valign: Gtk.Align.CENTER,
    });
    scale.set_format_value_func((_s, value) => `${Math.round(value)} %`);
    scale.set_value(settings.get_double(`${id}-image-blend`) * 100);
    scale.connect('value-changed', () => settings.set_double(`${id}-image-blend`, scale.get_value() / 100));
    blend.add_suffix(scale);

    const sync = () => {
        const path = settings.get_string(`${id}-image`);
        row.subtitle = path ? GLib.path_get_basename(path) : _('None: the wallpaper is used');
        clear.sensitive = Boolean(path);
        mode.sensitive = blend.sensitive = Boolean(path);
    };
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
    return [row, mode, blend];
}

function customRow(settings, id, cleanups) {
    const expander = new Adw.ExpanderRow({
        title: _('Custom style'),
        subtitle: _('Off: uses the preset or the global values'),
        show_enable_switch: true,
    });
    settings.bind(`${id}-custom`, expander, 'enable-expansion', Gio.SettingsBindFlags.DEFAULT);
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

const GRADIENT = () => [['off', 'down', 'up'], [_('Off'), _('Fade downwards'), _('Fade upwards')]];

// Options that only some elements have.
function extraRows(settings, id) {
    const [gradientValues, gradientLabels] = GRADIENT();
    switch (id) {
    case 'panel':
        return [
            stringCombo(settings, 'panel-proximity', _('When a window touches the bar'),
                _('Off: always glass. Solid: the theme background while a window touches it. Glass: glass only then, see-through otherwise.'),
                ['off', 'solid', 'glass'], [_('Off'), _('Solid'), _('Glass only then')]),
            switchRow(settings, 'panel-in-overview', _('Glass in the Overview'),
                _('Off: the bar is see-through in the Overview, like GNOME’s')),
            stringCombo(settings, 'panel-gradient', _('Fade'), '', gradientValues, gradientLabels),
        ];
    case 'window-list':
        return [stringCombo(settings, 'window-list-gradient', _('Fade'), '', gradientValues, gradientLabels)];
    case 'overview':
        return [spinRow(settings, 'overview-workspace-radius', _('Workspace corner radius'),
            _('-1 keeps the theme radius'), -1, 120)];
    case 'app-folders':
        return [
            switchRow(settings, 'app-folders-behind', _('Blur the apps behind an open folder'),
                _('Dynamic, only while a folder is open')),
            switchRow(settings, 'app-folders-tiles', _('Glass on the folder tiles'),
                _('The folders in the app grid, with rounded corners')),
        ];
    case 'dialogs':
        return [switchRow(settings, 'dialogs-behind', _('Blur the dimmed screen behind dialogs'),
            _('Dynamic, only while a dialog is open'))];
    default:
        return [];
    }
}

function elementRow({window, settings, cleanups, info, name, description}) {
    const {id} = info;
    const expander = new Adw.ExpanderRow({title: name, subtitle: description, show_enable_switch: true});
    settings.bind(`${id}-enabled`, expander, 'enable-expansion', Gio.SettingsBindFlags.DEFAULT);

    // Built when first opened, so the page opens fast.
    let built = false;
    expander.connect('notify::expanded', () => {
        if (built || !expander.expanded)
            return;
        built = true;
        const rows = [];
        if (info.dynamic)
            rows.push(modeCards(settings, id, info, cleanups));
        else
            rows.push(livePreview(settings, id, info, cleanups));
        rows.push(spinRow(settings, `${id}-radius`, _('Corner radius'), '', 0, 200));
        rows.push(stringCombo(settings, `${id}-corners`, _('Rounded corners'), '',
            ['all', 'top', 'bottom', 'none'], [_('All'), _('Top only'), _('Bottom only'), _('None')]));
        rows.push(switchRow(settings, `${id}-keep-theme`, _('Keep the theme background'),
            _('Draws the theme’s own background over the glass')));
        rows.push(presetRow(settings, id, cleanups));
        if (info.image)
            rows.push(...imageRows(window, settings, id, cleanups));
        rows.push(...extraRows(settings, id));
        rows.push(customRow(settings, id, cleanups));
        for (const row of rows)
            expander.add_row(row);
    });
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
