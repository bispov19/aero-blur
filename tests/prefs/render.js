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
const {exportText, parseExport} = await import(`file://${extensionDir}/prefs/behaviorPage.js`);
const {LOOKS, lookStyle} = await import(`file://${extensionDir}/lib/looks.js`);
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
// Pages, in window order.
const P = {styles: 0, appearance: 1, elements: 2, presets: 3, behavior: 4};

function checkStyles() {
    const page = pages[P.styles];
    const toggles = findAll(page, w => w instanceof Gtk.ToggleButton);
    const dock = toggles.find(b => b.label === 'Dock');
    dock?.set_active(true);
    const cards = findAll(page, w => w instanceof Gtk.ToggleButton && w.has_css_class('aero-mode-card'));
    if (cards.length !== 7)
        fail(`expected 7 style cards, found ${cards.length}`);
    cards.find(c => c.get_child()?.get_last_child()?.get_prev_sibling()?.label === 'Liquid Glass')?.set_active(true);
    const apply = findAll(page, w => w instanceof Gtk.Button && w.has_css_class('suggested-action'))[0];
    apply?.emit('clicked');
    if (settings.get_string('dash-preset') !== 'look-liquid' || settings.get_string('panel-preset') !== '' ||
        settings.get_string('dash-mode') !== 'static')
        fail(`applying Liquid Glass to the dock did not reach only the dock (${settings.get_string('dash-preset')}, ${settings.get_string('panel-preset')}, ${settings.get_string('dash-mode')})`);
    const preset = JSON.parse(settings.get_string('presets')).find(p => p.id === 'look-liquid');
    const liquid = lookStyle(LOOKS.find(l => l.id === 'liquid'));
    if (!preset?.style['liquid-glass'] || preset.style['blur-radius'] !== liquid['blur-radius'])
        fail('the Liquid Glass preset does not hold the Liquid Glass style');
    else
        print('PASS a style applies to the chosen place only');
    for (const key of settings.settings_schema.list_keys())
        settings.reset(key);
}

function checkControls() {
    const scales = findAll(pages[P.appearance], w => w instanceof Gtk.Scale);
    if (scales.length !== 25)
        fail(`expected 25 sliders on the Appearance page, found ${scales.length}`);
    scales[0].set_value(33);
    if (settings.get_int('blur-radius') !== 33)
        fail('moving the intensity slider does not write blur-radius');
    settings.set_double('brightness', 0.5);
    if (Math.round(scales[1].get_value()) !== 50)
        fail('a brightness change does not reach its slider');

    // Effect order: moving the first effect down swaps it with the second.
    const down = findAll(pages[P.appearance], w => w instanceof Gtk.Button && w.icon_name === 'go-down-symbolic')[0];
    down?.emit('clicked');
    const order = settings.get_value('effect-order').deepUnpack();
    if (order[0] !== 'contrast' || order[1] !== 'brightness')
        fail(`moving an effect down does not change the order (${order})`);

    // Elements page: rows are built when opened; the first element is the
    // top bar, and its last row is its custom style.
    settings.set_boolean('panel-custom', true);
    const elements = findAll(pages[P.elements], w => w instanceof Adw.ExpanderRow);
    if (elements.length !== 22)
        fail(`expected one row per element, found ${elements.length}`);
    elements.forEach(e => (e.expanded = true));
    const customs = findAll(pages[P.elements], w => w instanceof Adw.ExpanderRow && !elements.includes(w));
    if (customs.length !== 22)
        fail(`expected a custom style per element, found ${customs.length}`);
    customs[0].expanded = true;
    const customScale = findAll(customs[0], w => w instanceof Gtk.Scale)[0];
    customScale?.set_value(61);
    const style = settings.get_value('panel-style').deepUnpack();
    if (style['blur-radius']?.unpack() !== 61 || settings.get_int('blur-radius') !== 33)
        fail('the top bar custom intensity is not stored apart from the global one');
    const modeCards = findAll(pages[P.elements], w => w instanceof Gtk.ToggleButton && w.has_css_class('aero-mode-card'));
    modeCards[1]?.set_active(true);
    if (settings.get_string('panel-mode') !== 'dynamic')
        fail('clicking the dynamic preview card does not switch the mode');

    // Presets page: a look is added, then listed, duplicated.
    const addLook = findAll(pages[P.presets], w => w instanceof Gtk.Button && w.get_parent()?.has_css_class?.('aero-template'))[0];
    addLook?.emit('clicked');
    if (JSON.parse(settings.get_string('presets')).length !== 1)
        fail('adding a ready-made look does not create a preset');
    const duplicate = findAll(pages[P.presets], w => w instanceof Gtk.Button && w.icon_name === 'edit-copy-symbolic')[0];
    duplicate?.emit('clicked');
    if (JSON.parse(settings.get_string('presets')).length !== 2)
        fail('duplicating a preset does not work');

    // Behavior page: the settings file round-trips.
    settings.set_int('blur-radius', 12);
    const {values, skipped} = parseExport(settings, exportText(settings));
    if (skipped !== 0 || values.get('blur-radius')?.unpack() !== 12 ||
        values.size !== settings.settings_schema.list_keys().length)
        fail(`saving and loading the settings file does not round-trip (${values.size}, ${skipped})`);
    else
        print('PASS the settings file round-trips');
    let rejected = false;
    try {
        parseExport(settings, 'something else');
    } catch {
        rejected = true;
    }
    if (!rejected)
        fail('a file that is not an Aero Blur settings file is accepted');

    for (const key of settings.settings_schema.list_keys())
        settings.reset(key);
    elements.forEach(e => (e.expanded = false));
    if (Math.round(scales[0].get_value()) !== settings.get_int('blur-radius'))
        fail('restoring defaults does not update the sliders');
    else
        print('PASS controls, order, element styles, mode cards and presets read and write the settings');
}

function capture(i) {
    if (i >= pages.length) {
        window.close();
        loop.quit();
        return;
    }
    const page = pages[i];
    window.set_visible_page(page);
    // For pictures: open the first element so its preview cards show.
    if (i === P.elements && GLib.getenv('AERO_PREFS_EXPAND')) {
        const first = findAll(page, w => w instanceof Adw.ExpanderRow)[0];
        if (first)
            first.expanded = true;
    }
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
    checkStyles();
    checkControls();
    capture(0);
});
loop.run();
System.exit(failed ? 1 : 0);
