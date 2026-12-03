// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// tests/prefs/render.js — opens the real preferences window, moves some
// controls, visits every page and saves a picture of each one. Used by
// scripts/test-prefs.sh.
//
// Usage: gjs -m render.js <extension-dir> <out-dir> <light|dark>

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import Adw from 'gi://Adw?version=1';
import System from 'system';

const [extensionDir, outDir, scheme = 'light'] = ARGV;

// Do what the Extensions app does before loading a prefs.js.
String.prototype.format = imports.format.format;
Gio.resources_register(Gio.Resource.load(
    '/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource'));

Adw.init();
Adw.StyleManager.get_default().color_scheme =
    scheme === 'dark' ? Adw.ColorScheme.FORCE_DARK : Adw.ColorScheme.FORCE_LIGHT;

const {ExtensionPreferences} = await import(
    'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js');
let prefs = null;
ExtensionPreferences.lookupByUUID = () => prefs;

const metadata = JSON.parse(new TextDecoder().decode(
    GLib.file_get_contents(`${extensionDir}/metadata.json`)[1]));
metadata.path = extensionDir;
metadata.dir = Gio.File.new_for_path(extensionDir);

const Prefs = (await import(`file://${extensionDir}/prefs.js`)).default;
prefs = new Prefs(metadata);
const settings = prefs.getSettings();

const window = new Adw.PreferencesWindow();
const pages = [];
const add = window.add.bind(window);
window.add = page => {
    pages.push(page);
    add(page);
};
await prefs.fillPreferencesWindow(window);
window.set_default_size(760, Number(GLib.getenv('AERO_PREFS_HEIGHT') || 820));
window.present();

let failed = false;
const fail = text => {
    print(`FAIL ${text}`);
    failed = true;
};
const loop = new GLib.MainLoop(null, false);
const after = (ms, fn) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    try {
        fn();
    } catch (e) {
        fail(`${e}\n${e.stack}`);
        loop.quit();
    }
    return GLib.SOURCE_REMOVE;
});

function findAll(widget, predicate, found = []) {
    if (predicate(widget))
        found.push(widget);
    for (let child = widget.get_first_child(); child; child = child.get_next_sibling())
        findAll(child, predicate, found);
    return found;
}

// The controls write the settings, and settings changes reach the controls.
function checkControls() {
    const scales = findAll(pages[0], w => w instanceof Gtk.Scale);
    if (scales.length !== 10)
        fail(`expected 10 sliders on the General page, found ${scales.length}`);
    scales[0].set_value(33);
    if (settings.get_int('blur-radius') !== 33)
        fail('moving the intensity slider does not write blur-radius');
    settings.set_double('brightness', 0.5);
    if (Math.round(scales[1].get_value()) !== 50)
        fail('a brightness change does not reach its slider');

    // Element page: the first element is the top bar; open its custom style.
    settings.set_boolean('panel-custom', true);
    const expanders = findAll(pages[1], w => w instanceof Adw.ExpanderRow);
    if (expanders.length < 32)
        fail(`expected an expander per element and per custom style, found ${expanders.length}`);
    expanders.forEach(e => (e.expanded = true));
    const elementScales = findAll(pages[1], w => w instanceof Gtk.Scale);
    elementScales[0].set_value(61);
    const style = settings.get_value('panel-style').deepUnpack();
    if (style['blur-radius']?.unpack() !== 61 || settings.get_int('blur-radius') !== 33)
        fail('the top bar custom intensity is not stored apart from the global one');

    // Presets page: a preset shows up and can be duplicated.
    settings.set_string('presets', JSON.stringify([{id: 't1', name: 'Test preset', style: {}}]));
    const presetRows = findAll(pages[2], w => w instanceof Adw.ExpanderRow && w.title === 'Test preset');
    if (presetRows.length !== 1)
        fail('a saved preset is not listed');
    const duplicate = findAll(pages[2], w => w instanceof Gtk.Button && w.icon_name === 'edit-copy-symbolic')[0];
    duplicate?.emit('clicked');
    if (JSON.parse(settings.get_string('presets')).length !== 2)
        fail('duplicating a preset does not work');

    for (const key of settings.settings_schema.list_keys())
        settings.reset(key);
    expanders.forEach(e => (e.expanded = false));
    if (Math.round(scales[0].get_value()) !== settings.get_int('blur-radius'))
        fail('restoring defaults does not update the sliders');
    else
        print('PASS controls, element styles and presets read and write the settings');
}

function capture(i) {
    if (i >= pages.length) {
        window.close();
        loop.quit();
        return;
    }
    const page = pages[i];
    window.set_visible_page(page);
    const shoot = (tries = 0) => {
        const snapshot = new Gtk.Snapshot();
        new Gtk.WidgetPaintable({widget: window}).snapshot(snapshot, window.get_width(), window.get_height());
        const node = snapshot.to_node();
        if (!node && tries < 5) {
            after(400, () => shoot(tries + 1));
            return;
        }
        const file = `${outDir}/${scheme}-${i + 1}.png`;
        window.get_native().get_renderer().render_texture(node, null).save_to_png(file);
        print(`PASS page "${page.title}" (${scheme}) → ${file}`);
        capture(i + 1);
    };
    after(700, () => shoot());
}

function checkBottomTabs() {
    const bar = findAll(window, w => w instanceof Adw.ViewSwitcherBar)[0];
    if (!bar?.reveal)
        fail('the page tabs are not at the bottom of the window');
    else
        print('PASS the page tabs are at the bottom');
}

after(1200, () => {
    checkBottomTabs();
    checkControls();
    capture(0);
});
loop.run();
System.exit(failed ? 1 : 0);
