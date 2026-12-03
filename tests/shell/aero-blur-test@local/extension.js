// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// tests/shell/aero-blur-test@local — runs inside a headless GNOME Shell
// started by scripts/test-shell.sh, checks Aero Blur from the inside, prints
// "AEROTEST PASS|FAIL ..." lines and quits the Shell. Not part of the package.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const UUID = 'aero-blur@bispov19';

const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    resolve();
    return GLib.SOURCE_REMOVE;
}));

function report(ok, text) {
    console.log(`AEROTEST ${ok ? 'PASS' : 'FAIL'} ${text}`);
}

function findAll(root, predicate, found = []) {
    if (predicate(root))
        found.push(root);
    for (const child of root.get_children())
        findAll(child, predicate, found);
    return found;
}

const aeroActors = () => findAll(global.stage, a => (a.name ?? '').startsWith('aero-blur'));
const panelLayer = () => Main.layoutManager.uiGroup.get_children().find(a => a.name === 'aero-blur-panel');

const named = name => findAll(global.stage, a => a.name === name)[0] ?? null;
const blurOf = () => named('aero-blur-panel-glass-wallpaper')?.get_effect('aero-blur-static') ?? null;
const glass = () => named('aero-blur-panel-glass');

function saveArea(file, x, y, width, height) {
    return new Promise((resolve, reject) => {
        const stream = Gio.File.new_for_path(file).replace(null, false,
            Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        new Shell.Screenshot().screenshot_area(x, y, width, height, stream, (shooter, result) => {
            try {
                shooter.screenshot_area_finish(result);
                stream.close(null);
                resolve();
            } catch (e) {
                reject(e);
            }
        });
    });
}

async function waitFor(check, timeout = 3000) {
    for (let waited = 0; waited < timeout; waited += 100) {
        if (check())
            return true;
        await sleep(100);
    }
    return check();
}

async function run(settings) {
    const out = GLib.getenv('AERO_TEST_OUT');
    const panelBox = Main.layoutManager.panelBox;

    // 0. The Shell starts in the Overview: the glass waits there, then fades in.
    report(!glass()?.visible || glass()?.opacity === 0, 'the top bar glass is hidden in the Overview');
    Main.overview.hide();
    report(await waitFor(() => glass()?.visible && glass()?.opacity === 255),
        'the top bar glass fades in after leaving the Overview');

    // 1. The glass exists, right below the top bar, with a static blur.
    let layer = panelLayer();
    report(Boolean(layer), 'the top bar glass exists');
    const siblings = Main.layoutManager.uiGroup.get_children();
    report(siblings.indexOf(layer) === siblings.indexOf(panelBox) - 1,
        'the glass sits right below the top bar');
    report(Main.panel.has_style_class_name('aero-blur-panel'), 'the top bar gets the transparent style');
    const blur = blurOf();
    report(blur instanceof Shell.BlurEffect && blur.mode === Shell.BlurMode.ACTOR,
        'the blur is a Shell.BlurEffect in ACTOR mode (cached, static)');
    report(blur?.radius === settings.get_int('blur-radius'), 'the blur uses the global intensity');

    await sleep(500);
    const [lx, ly] = layer.get_transformed_position();
    const [px, py] = panelBox.get_transformed_position();
    report(lx === px && ly === py && layer.width === panelBox.width && layer.height === panelBox.height,
        `the glass covers the top bar (${layer.width}x${layer.height} at ${lx},${ly})`);

    // 2. The wallpaper copy lines up with the monitor.
    const wallpaper = named('aero-blur-panel-glass-wallpaper');
    const monitor = Main.layoutManager.primaryMonitor;
    const [wx, wy] = wallpaper.get_transformed_position();
    report(wx === monitor.x && wy === monitor.y && wallpaper.width === monitor.width,
        'the blurred wallpaper lines up with the real one');

    if (out) {
        await sleep(1500);
        await saveArea(`${out}/full.png`, monitor.x, monitor.y, monitor.width, monitor.height);
        await saveArea(`${out}/closeup.png`, monitor.x + monitor.width - 760, monitor.y, 760, 300);
        console.log(`AEROTEST INFO screenshots saved in ${out}`);
    }

    const tiles = named('aero-blur-panel-glass-noise')?.get_children() ?? [];
    const covered = tiles.reduce((max, t) => Math.max(max, t.x + t.width), 0);
    report(covered >= monitor.width, `the grain covers the whole width (${tiles.length} tiles)`);

    // 3. Settings apply in place.
    settings.set_int('blur-radius', 12);
    report(await waitFor(() => blurOf()?.radius === 12), 'changing the intensity updates the blur');
    settings.set_value('panel-style', new GLib.Variant('a{sv}', {'blur-radius': new GLib.Variant('i', 77)}));
    settings.set_boolean('panel-custom', true);
    report(await waitFor(() => blurOf()?.radius === 77), 'the top bar custom style overrides the global one');
    settings.set_boolean('panel-custom', false);
    report(await waitFor(() => blurOf()?.radius === 12), 'turning the custom style off goes back to global');
    settings.set_double('brightness', 0.4);
    report(await waitFor(() => Math.abs(blurOf()?.brightness - 0.4) < 0.01), 'brightness applies');
    const noise = () => named('aero-blur-panel-glass-noise');
    settings.set_double('noise', 0.2);
    report(await waitFor(() => noise()?.visible && noise()?.opacity === 51), 'noise strength applies');
    settings.set_double('noise', 0);
    report(await waitFor(() => noise()?.visible === false), 'noise 0 hides the grain layer');
    settings.set_string('tint-color', 'not a color');
    report(await waitFor(() => Boolean(panelLayer())), 'an invalid color does not break the glass');
    for (const key of settings.settings_schema.list_keys())
        settings.reset(key);

    // 4. Switching the element off creates and keeps nothing.
    settings.set_boolean('panel-enabled', false);
    report(await waitFor(() => aeroActors().length === 0 && !Main.panel.has_style_class_name('aero-blur-panel')),
        'top bar off: no actors and the original style is back');
    settings.set_boolean('panel-enabled', true);
    report(await waitFor(() => Boolean(panelLayer())), 'top bar on again: the glass is back');

    Main.overview.show();
    report(await waitFor(() => glass()?.visible === false), 'opening the Overview hides the glass');
    Main.overview.hide();
    report(await waitFor(() => glass()?.visible && glass()?.opacity === 255), 'closing the Overview shows it again');

    // Another extension moving the bar: the wallpaper copy follows.
    const oldY = panelBox.y;
    panelBox.y = monitor.y + monitor.height - panelBox.height;
    await sleep(300);
    const [, wy2] = named('aero-blur-panel-glass-wallpaper').get_transformed_position();
    report(wy2 === monitor.y, 'the wallpaper stays lined up when the bar moves to the bottom');
    panelBox.y = oldY;
    await sleep(200);

    // 5. A monitor change rebuilds the glass, still lined up.
    Main.layoutManager.emit('monitors-changed');
    await sleep(300);
    report(aeroActors().filter(a => a.name === 'aero-blur-panel').length === 1,
        'after monitors-changed there is exactly one glass');

    // 6. disable() leaves nothing behind; enable() brings everything back.
    Main.extensionManager.disableExtension(UUID);
    report(await waitFor(() => aeroActors().length === 0 && !Main.panel.has_style_class_name('aero-blur-panel')),
        'disable() removes every actor, effect and style');
    Main.extensionManager.enableExtension(UUID);
    report(await waitFor(() => Boolean(panelLayer())), 'enable() after disable() works');
    for (let i = 0; i < 5; i++) {
        Main.extensionManager.disableExtension(UUID);
        Main.extensionManager.enableExtension(UUID);
    }
    await sleep(300);
    report(aeroActors().filter(a => a.name === 'aero-blur-panel').length === 1,
        'five quick disable/enable cycles leave exactly one glass');
}

export default class AeroBlurTest extends Extension {
    enable() {
        const ext = Main.extensionManager.lookup(UUID);
        const source = Gio.SettingsSchemaSource.new_from_directory(
            GLib.build_filenamev([ext.path, 'schemas']),
            Gio.SettingsSchemaSource.get_default(), false);
        const settings = new Gio.Settings({
            settings_schema: source.lookup('org.gnome.shell.extensions.aero-blur', false),
        });

        const start = () => {
            run(settings)
                .catch(e => report(false, `exception: ${e}\n${e.stack}`))
                .finally(() => {
                    console.log('AEROTEST DONE');
                    global.context.terminate();
                });
        };
        if (Main.layoutManager._startingUp)
            Main.layoutManager.connect('startup-complete', () => sleep(1000).then(start));
        else
            sleep(1000).then(start);
    }

    disable() {
    }
}
