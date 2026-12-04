// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/presetsPage.js — "Presets" page: start from a ready-made look (with
// a preview), create, rename, edit, duplicate, delete and apply presets, and
// pick a preset for the light and for the dark system style.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {ELEMENTS, readGlobalStyle, readPresets, resolveOptions, writePresets} from '../lib/style.js';
import {GlassPreview} from './preview.js';
import {PresetStore, addStyleRows} from './widgets.js';

const newId = () => `preset-${GLib.uuid_string_random().slice(0, 8)}`;

/** Ready-made looks, designed for Aero Blur. Values not set keep the global ones. */
function templates() {
    return [
        {name: _('Frosted'), style: {
            'blur-radius': 40, 'brightness': 0.75, 'tint-color': 'rgb(16,18,26)', 'tint-opacity': 0.25,
            'noise': 0.04, 'saturation': 1.0, 'liquid-glass': false,
        }},
        {name: _('Crystal'), style: {
            'blur-radius': 18, 'brightness': 1.0, 'saturation': 1.3, 'tint-color': 'rgb(255,255,255)',
            'tint-opacity': 0.08, 'noise': 0.02, 'border': true, 'liquid-glass': false,
        }},
        {name: _('Liquid'), style: {
            'blur-radius': 24, 'brightness': 0.9, 'saturation': 1.4, 'tint-color': 'rgb(20,24,36)',
            'tint-opacity': 0.12, 'liquid-glass': true, 'liquid-intensity': 0.8, 'liquid-glare': 0.8,
            'liquid-specular': 0.6, 'liquid-edge-glow': 0.4,
        }},
        {name: _('Mist'), style: {
            'blur-radius': 70, 'brightness': 1.1, 'tint-color': 'rgb(235,238,245)', 'tint-opacity': 0.35,
            'tint-blend': 'screen', 'noise': 0.06, 'liquid-glass': false,
        }},
        {name: _('Night'), style: {
            'blur-radius': 50, 'brightness': 0.5, 'contrast': 1.1, 'tint-color': 'rgb(11,14,26)',
            'tint-opacity': 0.5, 'tint-blend': 'multiply', 'liquid-glass': false,
        }},
        {name: _('Retro'), style: {
            'blur-radius': 10, 'pixelate': 6, 'saturation': 1.2, 'tint-opacity': 0.15, 'liquid-glass': false,
        }},
    ];
}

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

function addPreset(settings, name, style) {
    const presets = readPresets(settings);
    presets.push({id: newId(), name: uniqueName(presets, name), style: {...readGlobalStyle(settings), ...style}});
    writePresets(settings, presets);
}

function confirm(window, heading, body, action, label, apply) {
    const dialog = new Adw.AlertDialog({heading, body, close_response: 'cancel', default_response: 'cancel'});
    dialog.add_response('cancel', _('Cancel'));
    dialog.add_response(action, label);
    dialog.set_response_appearance(action, action === 'delete'
        ? Adw.ResponseAppearance.DESTRUCTIVE : Adw.ResponseAppearance.SUGGESTED);
    dialog.connect('response', (_dialog, response) => {
        if (response === action)
            apply();
    });
    dialog.present(window);
}

function previewFor(settings, style, height) {
    const preview = new GlassPreview({shape: 'popup', height, width_request: Math.round(height * 1.6),
        hexpand: false, can_target: false});
    preview.update({...readGlobalStyle(settings), ...style}, resolveOptions(settings, 'quick-settings'));
    return preview;
}

function templateGroup(settings) {
    const group = new Adw.PreferencesGroup({
        title: _('Start from a look'),
        description: _('Adds a preset made from a ready-made look; change it afterwards as you like.'),
    });
    const flow = new Gtk.FlowBox({
        selection_mode: Gtk.SelectionMode.NONE, column_spacing: 12, row_spacing: 12,
        min_children_per_line: 2, max_children_per_line: 3, homogeneous: true,
    });
    for (const template of templates()) {
        const card = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 6,
            css_classes: ['card', 'aero-template']});
        const preview = previewFor(settings, template.style, 100);
        preview.hexpand = true;
        card.append(preview);
        const add = new Gtk.Button({label: _('Add “%s”').format(template.name), css_classes: ['flat'],
            margin_bottom: 4});
        add.connect('clicked', () => addPreset(settings, template.name, template.style));
        card.append(add);
        flow.append(card);
    }
    group.add(flow);
    return group;
}

function presetRow({window, settings, cleanups, preset}) {
    const expander = new Adw.ExpanderRow({title: preset.name, use_markup: false});
    const thumb = previewFor(settings, preset.style, 46);
    expander.add_prefix(thumb);

    const name = new Adw.EntryRow({title: _('Name'), text: preset.name, show_apply_button: true});
    name.connect('apply', () => {
        const text = name.text.trim();
        const presets = readPresets(settings);
        const target = presets.find(p => p.id === preset.id);
        if (text && target) {
            target.name = text;
            writePresets(settings, presets);
        }
    });
    expander.add_row(name);

    const everywhere = new Adw.ButtonRow({title: _('Use on every element'), start_icon_name: 'emblem-ok-symbolic'});
    everywhere.connect('activated', () => confirm(window, _('Use “%s” everywhere?').format(preset.name),
        _('Every element will use this preset. Their custom styles stay as they are.'),
        'apply', _('Use everywhere'), () => {
            for (const {id} of ELEMENTS)
                settings.set_string(`${id}-preset`, preset.id);
        }));
    expander.add_row(everywhere);

    let built = false;
    expander.connect('notify::expanded', () => {
        if (built || !expander.expanded)
            return;
        built = true;
        addStyleRows({expander, store: new PresetStore(settings, preset.id), settings, cleanups});
    });

    const duplicate = new Gtk.Button({icon_name: 'edit-copy-symbolic', valign: Gtk.Align.CENTER,
        tooltip_text: _('Duplicate')});
    const remove = new Gtk.Button({icon_name: 'user-trash-symbolic', valign: Gtk.Align.CENTER,
        tooltip_text: _('Delete')});
    duplicate.add_css_class('flat');
    remove.add_css_class('flat');
    expander.add_suffix(duplicate);
    expander.add_suffix(remove);

    duplicate.connect('clicked', () => {
        const presets = readPresets(settings);
        const source = presets.find(p => p.id === preset.id);
        if (!source)
            return;
        presets.push({id: newId(), name: uniqueName(presets, _('%s (copy)').format(source.name)),
            style: {...source.style}});
        writePresets(settings, presets);
    });
    remove.connect('clicked', () => confirm(window, _('Delete “%s”?').format(preset.name),
        _('Elements that use it go back to the global values.'), 'delete', _('Delete'), () => {
            writePresets(settings, readPresets(settings).filter(p => p.id !== preset.id));
            for (const key of [...ELEMENTS.map(e => `${e.id}-preset`), 'light-preset', 'dark-preset']) {
                if (settings.get_string(key) === preset.id)
                    settings.set_string(key, '');
            }
        }));

    // The thumbnail follows edits of the preset.
    const handler = settings.connect('changed::presets', () => {
        const current = readPresets(settings).find(p => p.id === preset.id);
        if (current)
            thumb.update({...readGlobalStyle(settings), ...current.style},
                resolveOptions(settings, 'quick-settings'));
    });
    cleanups.push(() => settings.disconnect(handler));
    return expander;
}

function presetCombo(settings, key, title, cleanups) {
    const row = new Adw.ComboRow({title});
    let ids = [];
    let updating = false;
    const rebuild = () => {
        const presets = readPresets(settings);
        ids = ['', ...presets.map(p => p.id)];
        updating = true;
        row.model = Gtk.StringList.new([_('Global values'), ...presets.map(p => p.name)]);
        row.selected = Math.max(0, ids.indexOf(settings.get_string(key)));
        updating = false;
    };
    rebuild();
    row.connect('notify::selected', () => {
        if (!updating)
            settings.set_string(key, ids[row.selected] ?? '');
    });
    const handler = settings.connect('changed', (_s, changed) => {
        if (changed === 'presets' || changed === key)
            rebuild();
    });
    cleanups.push(() => settings.disconnect(handler));
    return row;
}

function schemeGroup(settings, cleanups) {
    const group = new Adw.PreferencesGroup({
        title: _('Light and dark style'),
        description: _('Change the look by itself when the system switches between the light and the dark style. Elements with their own preset keep it.'),
    });
    const follow = new Adw.SwitchRow({title: _('Follow the system style')});
    settings.bind('follow-scheme', follow, 'active', Gio.SettingsBindFlags.DEFAULT);
    group.add(follow);
    for (const [key, title] of [['light-preset', _('Preset for the light style')],
        ['dark-preset', _('Preset for the dark style')]]) {
        const row = presetCombo(settings, key, title, cleanups);
        settings.bind('follow-scheme', row, 'sensitive', Gio.SettingsBindFlags.GET);
        group.add(row);
    }
    return group;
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

    page.add(templateGroup(settings));

    const actions = new Adw.PreferencesGroup({
        title: _('Your presets'),
        description: _('A preset is a named style. Pick one for any element on the Elements page.'),
    });
    const create = new Adw.ButtonRow({
        title: _('New preset from the global values'),
        start_icon_name: 'list-add-symbolic',
    });
    create.connect('activated', () => addPreset(settings, _('My preset'), {}));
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
                subtitle: _('Add a look above, or create one from the global values.'),
            }));
        }
        for (const preset of presets)
            list.add(presetRow({window, settings, cleanups, preset}));
        page.add(list);
        // Keep the scheme group last.
        if (schemes) {
            page.remove(schemes);
            page.add(schemes);
        }
    };
    let schemes = null;
    rebuild();
    schemes = schemeGroup(settings, cleanups);
    page.add(schemes);
    const handler = settings.connect('changed::presets', rebuild);
    cleanups.push(() => settings.disconnect(handler));
    return page;
}
