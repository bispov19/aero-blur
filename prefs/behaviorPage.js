// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/behaviorPage.js — "Behavior" page: power saver, text contrast (with
// previews), saving and loading all settings, and detailed logs.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {migrate} from '../lib/migrate.js';
import {readGlobalStyle, resolveOptions} from '../lib/style.js';
import {GlassPreview} from './preview.js';

const FILE_HEADER = '# Aero Blur settings';

/** Every key in GVariant text, one per line. */
export function exportText(settings) {
    const lines = [FILE_HEADER, '[org.gnome.shell.extensions.aero-blur]'];
    for (const key of settings.settings_schema.list_keys().sort())
        lines.push(`${key}=${settings.get_value(key).print(true)}`);
    return `${lines.join('\n')}\n`;
}

/**
 * Reads exported settings without changing anything.
 *
 * @returns {{values: Map<string, GLib.Variant>, skipped: number}}
 */
export function parseExport(settings, text) {
    if (!text.startsWith(FILE_HEADER))
        throw new Error(_('This is not an Aero Blur settings file.'));
    const schema = settings.settings_schema;
    const values = new Map();
    let skipped = 0;
    for (const line of text.split('\n')) {
        const at = line.indexOf('=');
        if (line.startsWith('#') || line.startsWith('[') || at < 1)
            continue;
        const key = line.slice(0, at).trim();
        if (!schema.has_key(key)) {
            skipped++;
            continue;
        }
        try {
            const type = schema.get_key(key).get_value_type();
            const value = GLib.Variant.parse(type, line.slice(at + 1), null, null);
            if (schema.get_key(key).range_check(value))
                values.set(key, value);
            else
                skipped++;
        } catch {
            skipped++;
        }
    }
    return {values, skipped};
}

function message(window, heading, body) {
    const dialog = new Adw.AlertDialog({heading, body});
    dialog.add_response('ok', _('OK'));
    dialog.present(window);
}

function exportSettings(window, settings) {
    const dialog = new Gtk.FileDialog({title: _('Save Aero Blur settings'), initial_name: 'aero-blur-settings.txt'});
    dialog.save(window, null, (_dialog, result) => {
        let file;
        try {
            file = dialog.save_finish(result);
        } catch {
            return;
        }
        const bytes = new GLib.Bytes(new TextEncoder().encode(exportText(settings)));
        file.replace_contents_bytes_async(bytes, null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null,
            (_file, res) => {
                try {
                    file.replace_contents_finish(res);
                } catch (e) {
                    message(window, _('Could not save the settings'), e.message);
                }
            });
    });
}

function importSettings(window, settings) {
    const dialog = new Gtk.FileDialog({title: _('Load Aero Blur settings')});
    dialog.open(window, null, (_dialog, result) => {
        let file;
        try {
            file = dialog.open_finish(result);
        } catch {
            return;
        }
        file.load_contents_async(null, (_file, res) => {
            let parsed;
            try {
                const [, contents] = file.load_contents_finish(res);
                parsed = parseExport(settings, new TextDecoder().decode(contents));
            } catch (e) {
                message(window, _('Could not load this file'), e.message);
                return;
            }
            const confirm = new Adw.AlertDialog({
                heading: _('Load these settings?'),
                body: _('%d settings will replace the current ones.').format(parsed.values.size) +
                    (parsed.skipped ? ` ${_('%d unknown or invalid lines are left out.').format(parsed.skipped)}` : ''),
                close_response: 'cancel',
            });
            confirm.add_response('cancel', _('Cancel'));
            confirm.add_response('load', _('Load'));
            confirm.set_response_appearance('load', Adw.ResponseAppearance.SUGGESTED);
            confirm.connect('response', (_c, response) => {
                if (response !== 'load')
                    return;
                for (const key of settings.settings_schema.list_keys())
                    settings.reset(key);
                for (const [key, value] of parsed.values)
                    settings.set_value(key, value);
                migrate(settings);
            });
            confirm.present(window);
        });
    });
}

function contrastPreviews(settings, cleanups) {
    const box = new Gtk.Box({spacing: 12, homogeneous: true, margin_top: 8, margin_bottom: 8,
        margin_start: 12, margin_end: 12});
    const previews = [true, false].map(dark => {
        const inner = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 4});
        const preview = new GlassPreview({shape: 'card', height: 110});
        preview.dark = dark;
        inner.append(preview);
        inner.append(new Gtk.Label({label: dark ? _('Dark style (light text)') : _('Light style (dark text)'),
            css_classes: ['dim-label', 'caption']}));
        box.append(inner);
        return {preview, dark};
    });
    const refresh = () => {
        const style = readGlobalStyle(settings);
        // The preview shows the guard as a brightness limit (the Shell does
        // it per pixel).
        const guard = settings.get_string('text-contrast') === 'auto';
        const level = settings.get_double('text-contrast-level');
        for (const {preview, dark} of previews) {
            const shown = {...style};
            if (guard && dark)
                shown.brightness = Math.min(style.brightness, 0.9 - 0.5 * level);
            if (guard && !dark) {
                shown['tint-color'] = 'rgb(255,255,255)';
                shown['tint-opacity'] = Math.max(style['tint-opacity'], 0.25 + 0.4 * level);
            }
            preview.update(shown, resolveOptions(settings, 'notifications'));
        }
    };
    refresh();
    const handler = settings.connect('changed', refresh);
    cleanups.push(() => settings.disconnect(handler));
    return new Gtk.ListBoxRow({child: box, activatable: false, selectable: false});
}

/**
 * @param {object} params
 * @param {Adw.PreferencesWindow} params.window
 * @param {Gio.Settings} params.settings
 * @param {Array<function()>} params.cleanups
 * @returns {Adw.PreferencesPage}
 */
export function buildBehaviorPage({window, settings, cleanups}) {
    const page = new Adw.PreferencesPage({
        title: _('Behavior'),
        icon_name: 'preferences-other-symbolic',
    });

    const power = new Adw.PreferencesGroup({
        title: _('Power saver'),
        description: _('What the glass does while the system is in power saver mode.'),
    });
    const powerValues = ['ignore', 'static', 'off'];
    const powerRow = new Adw.ComboRow({
        title: _('In power saver mode'),
        model: Gtk.StringList.new([_('Keep everything'), _('Static glass only (recommended)'), _('No glass')]),
    });
    const powerHint = () => {
        powerRow.subtitle = [
            _('Nothing changes.'),
            _('Dynamic glass and liquid glass are paused; the light, cached glass stays.'),
            _('Every glass is removed until power saver mode ends.'),
        ][powerRow.selected] ?? '';
    };
    powerRow.selected = Math.max(0, powerValues.indexOf(settings.get_string('power-saver')));
    powerHint();
    powerRow.connect('notify::selected', () => {
        settings.set_string('power-saver', powerValues[powerRow.selected] ?? 'static');
        powerHint();
    });
    power.add(powerRow);
    page.add(power);

    const contrast = new Adw.PreferencesGroup({
        title: _('Readable text'),
        description: _('Keeps the Shell’s text readable over bright or dark wallpapers: with the dark style the glass never gets too bright, with the light style never too dark.'),
    });
    const guard = new Adw.SwitchRow({title: _('Keep the text readable')});
    guard.active = settings.get_string('text-contrast') === 'auto';
    guard.connect('notify::active', () => settings.set_string('text-contrast', guard.active ? 'auto' : 'off'));
    contrast.add(guard);
    const level = new Adw.ActionRow({title: _('Strength')});
    const scale = new Gtk.Scale({
        adjustment: new Gtk.Adjustment({lower: 10, upper: 100, step_increment: 1}),
        draw_value: true, value_pos: Gtk.PositionType.RIGHT, hexpand: true, width_request: 200,
        valign: Gtk.Align.CENTER,
    });
    scale.set_format_value_func((_s, value) => `${Math.round(value)} %`);
    scale.set_value(settings.get_double('text-contrast-level') * 100);
    scale.connect('value-changed', () => settings.set_double('text-contrast-level', scale.get_value() / 100));
    level.add_suffix(scale);
    guard.bind_property('active', level, 'sensitive', 2 /* SYNC_CREATE */);
    contrast.add(level);
    contrast.add(contrastPreviews(settings, cleanups));
    page.add(contrast);

    const backup = new Adw.PreferencesGroup({
        title: _('Save and load'),
        description: _('All Aero Blur settings, presets included, in a text file.'),
    });
    const save = new Adw.ButtonRow({title: _('Save settings to a file…'), start_icon_name: 'document-save-symbolic'});
    save.connect('activated', () => exportSettings(window, settings));
    const load = new Adw.ButtonRow({title: _('Load settings from a file…'), start_icon_name: 'document-open-symbolic'});
    load.connect('activated', () => importSettings(window, settings));
    backup.add(save);
    backup.add(load);
    page.add(backup);

    const debug = new Adw.PreferencesGroup({title: _('Troubleshooting')});
    const debugRow = new Adw.SwitchRow({
        title: _('Detailed messages'),
        subtitle: _('Writes what Aero Blur does to the system log (journalctl)'),
    });
    settings.bind('debug', debugRow, 'active', Gio.SettingsBindFlags.DEFAULT);
    debug.add(debugRow);
    page.add(debug);

    return page;
}
