// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/presetsPage.js — "Presets" page: create, rename, edit, duplicate and
// delete named styles. Elements pick a preset on the Elements page.

import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {ELEMENTS, readGlobalStyle, readPresets, writePresets} from '../lib/style.js';
import {PresetStore, addStyleRows} from './widgets.js';

const newId = () => `preset-${GLib.uuid_string_random().slice(0, 8)}`;

function uniqueName(presets, base) {
    const names = new Set(presets.map(p => p.name));
    if (!names.has(base))
        return base;
    for (let i = 2; ; i++) {
        const name = `${base} ${i}`;
        if (!names.has(name))
            return name;
    }
}

function confirmDelete(window, settings, preset) {
    const dialog = new Adw.AlertDialog({
        heading: _('Delete “%s”?').format(preset.name),
        body: _('Elements that use it go back to the global values.'),
        close_response: 'cancel',
        default_response: 'cancel',
    });
    dialog.add_response('cancel', _('Cancel'));
    dialog.add_response('delete', _('Delete'));
    dialog.set_response_appearance('delete', Adw.ResponseAppearance.DESTRUCTIVE);
    dialog.connect('response', (_dialog, response) => {
        if (response !== 'delete')
            return;
        writePresets(settings, readPresets(settings).filter(p => p.id !== preset.id));
        for (const {id} of ELEMENTS) {
            if (settings.get_string(`${id}-preset`) === preset.id)
                settings.set_string(`${id}-preset`, '');
        }
    });
    dialog.present(window);
}

function presetRow({window, settings, cleanups, preset}) {
    const expander = new Adw.ExpanderRow({title: preset.name, use_markup: false});

    const name = new Adw.EntryRow({title: _('Name'), text: preset.name, show_apply_button: true});
    name.connect('apply', () => {
        const text = name.text.trim();
        if (!text)
            return;
        const presets = readPresets(settings);
        const target = presets.find(p => p.id === preset.id);
        if (target) {
            target.name = text;
            writePresets(settings, presets);
        }
    });
    expander.add_row(name);

    let built = false;
    expander.connect('notify::expanded', () => {
        if (built || !expander.expanded)
            return;
        built = true;
        addStyleRows({expander, store: new PresetStore(settings, preset.id), settings, cleanups});
    });

    const duplicate = new Gtk.Button({
        icon_name: 'edit-copy-symbolic', valign: Gtk.Align.CENTER, tooltip_text: _('Duplicate'),
    });
    const remove = new Gtk.Button({
        icon_name: 'user-trash-symbolic', valign: Gtk.Align.CENTER, tooltip_text: _('Delete'),
    });
    duplicate.add_css_class('flat');
    remove.add_css_class('flat');
    expander.add_suffix(duplicate);
    expander.add_suffix(remove);

    duplicate.connect('clicked', () => {
        const presets = readPresets(settings);
        const source = presets.find(p => p.id === preset.id);
        if (!source)
            return;
        presets.push({
            id: newId(),
            name: uniqueName(presets, _('%s (copy)').format(source.name)),
            style: {...source.style},
        });
        writePresets(settings, presets);
    });
    remove.connect('clicked', () => confirmDelete(window, settings, preset));
    return expander;
}

/**
 * @param {object} params
 * @param {Adw.PreferencesWindow} params.window
 * @param {Gio.Settings} params.settings
 * @param {Array<function()>} params.cleanups
 * @returns {Adw.PreferencesPage}
 */
export function buildPresetsPage({window, settings, cleanups}) {
    const page = new Adw.PreferencesPage({
        title: _('Presets'),
        icon_name: 'view-list-bullet-symbolic',
    });

    const actions = new Adw.PreferencesGroup({
        title: _('Presets'),
        description: _('A preset is a named style. Pick one for any element on the Elements page.'),
    });
    const create = new Adw.ButtonRow({
        title: _('New preset from the global values'),
        start_icon_name: 'list-add-symbolic',
    });
    create.connect('activated', () => {
        const presets = readPresets(settings);
        presets.push({
            id: newId(),
            name: uniqueName(presets, _('My preset')),
            style: readGlobalStyle(settings),
        });
        writePresets(settings, presets);
    });
    actions.add(create);
    page.add(actions);

    let list = null;
    let signature = '';
    // Rebuild only when presets are added, removed or renamed, so editing a
    // value does not close the row being edited.
    const rebuild = () => {
        const presets = readPresets(settings);
        const now = presets.map(p => `${p.id}:${p.name}`).join('|');
        if (list && now === signature)
            return;
        signature = now;
        if (list)
            page.remove(list);
        list = new Adw.PreferencesGroup();
        if (presets.length === 0) {
            list.add(new Adw.ActionRow({
                title: _('No presets yet'),
                subtitle: _('Create one from the global values, then change it here.'),
            }));
        }
        for (const preset of presets)
            list.add(presetRow({window, settings, cleanups, preset}));
        page.add(list);
    };
    rebuild();
    const handler = settings.connect('changed::presets', rebuild);
    cleanups.push(() => settings.disconnect(handler));
    return page;
}
