// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// tests/shell/aero-blur-test@local — runs inside a headless GNOME Shell
// started by scripts/test-shell.sh, checks Aero Blur from the inside, prints
// "AEROTEST PASS|FAIL|INFO ..." lines and quits the Shell. Not packaged.
//
// AERO_TEST_OUT: also save screenshots there.
// AERO_TEST_PERF: run the performance scenes instead (scripts/perf.sh).

import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as AltTab from 'resource:///org/gnome/shell/ui/altTab.js';
import * as AppDisplay from 'resource:///org/gnome/shell/ui/appDisplay.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as WorkspaceSwitcherPopup from 'resource:///org/gnome/shell/ui/workspaceSwitcherPopup.js';

import {runCompat} from './compat.js';
import {runFlicker} from './flicker.js';
import {runFolderMotion} from './folderMotion.js';
import {runFolders} from './folders.js';
import {runSiblings} from './siblings.js';
import {runSnapshot} from './snapshot.js';
import {runPerf} from './perf.js';
import {runPopupMotion} from './popupMotion.js';

export const UUID = 'aero-blur@bispov19';
export const EFFECT = 'aero-blur-glass';

export const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    resolve();
    return GLib.SOURCE_REMOVE;
}));

export function report(ok, text) {
    console.log(`AEROTEST ${ok ? 'PASS' : 'FAIL'} ${text}`);
}

export function info(text) {
    console.log(`AEROTEST INFO ${text}`);
}

export function findAll(root, predicate, found = []) {
    if (predicate(root))
        found.push(root);
    for (const child of root.get_children())
        findAll(child, predicate, found);
    return found;
}

const glassed = () => findAll(global.stage, a => Boolean(a.get_effect(EFFECT)));
export const hasGlass = actor => Boolean(actor?.get_effect(EFFECT));

export async function waitFor(check, timeout = 3000) {
    for (let waited = 0; waited < timeout; waited += 100) {
        try {
            if (check())
                return true;
        } catch {
        }
        await sleep(100);
    }
    try {
        return Boolean(check());
    } catch {
        return false;
    }
}

export function saveArea(file, x, y, width, height) {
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

export async function startWindow(...args) {
    const launcher = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.NONE});
    launcher.spawnv(['gjs', '-m', GLib.getenv('AERO_TEST_WINDOW'), ...args]);
    return waitFor(() => global.display.list_all_windows().length > 0, 15000);
}

// Captures the whole primary monitor, like GNOME's screenshot tool does, then
// crops: a whole-screen capture is what dynamic glass can read from.
// The test Shell talks to this machine's NetworkManager: hide the network
// name so no personal data ends up in published pictures.
function hidePersonalData() {
    for (const toggle of findAll(global.stage, a => 'subtitle' in a && 'title' in a)) {
        if (/wi-?fi|wireless|sem fio|rede/i.test(toggle.title ?? '') && toggle.subtitle)
            toggle.subtitle = 'Home';
    }
}

export async function shoot(out, name, rect) {
    if (!out)
        return;
    hidePersonalData();
    const monitor = Main.layoutManager.primaryMonitor;
    await sleep(700);
    const file = `${out}/${name}.png`;
    await saveArea(file, monitor.x, monitor.y, monitor.width, monitor.height);
    if (!rect || !rect.every(Number.isFinite) || rect[2] < 1 || rect[3] < 1)
        return;
    const [x, y, w, h] = rect.map(Math.round);
    const full = GdkPixbuf.Pixbuf.new_from_file(file);
    full.savev(`${out}/${name}-full.png`, 'png', [], []);
    // The capture is in physical pixels; the rectangle is in logical ones.
    const k = full.width / monitor.width;
    const cx = Math.max(0, Math.round((x - monitor.x) * k));
    const cy = Math.max(0, Math.round((y - monitor.y) * k));
    full.new_subpixbuf(cx, cy, Math.min(Math.round(w * k), full.width - cx),
        Math.min(Math.round(h * k), full.height - cy)).savev(file, 'png', [], []);
}

/**
 * Applies a fractional interface scale (like 133 %) to the test monitor
 * through Mutter's display configuration, as Settings does.
 *
 * @param {number} wanted
 */
export async function useFractionalScale(wanted) {
    const call = (method, params) => new Promise((resolve, reject) => {
        Gio.DBus.session.call('org.gnome.Mutter.DisplayConfig', '/org/gnome/Mutter/DisplayConfig',
            'org.gnome.Mutter.DisplayConfig', method, params, null, Gio.DBusCallFlags.NONE, -1, null,
            (conn, res) => {
                try {
                    resolve(conn.call_finish(res));
                } catch (e) {
                    reject(e);
                }
            });
    });
    const [serial, monitors] = (await call('GetCurrentState', null)).deepUnpack();
    const logical = [];
    let x = 0;
    for (const [[connector], modes] of monitors) {
        const mode = modes.find(m => m[6]?.['is-current']?.deepUnpack?.()) ?? modes[0];
        const scales = mode[5];
        const scale = scales.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a), scales[0]);
        logical.push([x, 0, scale, 0, logical.length === 0, [[connector, mode[0], {}]]]);
        x += Math.round(mode[1] / scale);
    }
    await call('ApplyMonitorsConfig', new GLib.Variant('(uua(iiduba(ssa{sv}))a{sv})', [serial, 1, logical, {}]));
    await sleep(1500);
    info(`scale ${logical.map(l => l[2]).join(', ')}`);
}

export function rectOf(actor, margin = 90) {
    const ext = actor.get_transformed_extents();
    const monitor = Main.layoutManager.primaryMonitor;
    const x = Math.max(monitor.x, ext.get_x() - margin);
    const y = Math.max(monitor.y, ext.get_y() - margin);
    const x2 = Math.min(monitor.x + monitor.width, ext.get_x() + ext.get_width() + margin);
    const y2 = Math.min(monitor.y + monitor.height, ext.get_y() + ext.get_height() + margin * 1.6);
    return [x, y, x2 - x, y2 - y];
}

async function run(settings) {
    const out = GLib.getenv('AERO_TEST_OUT');
    const quickSettings = Main.panel.statusArea.quickSettings.menu;
    const dateMenu = Main.panel.statusArea.dateMenu.menu;

    // --- Top bar and Overview at startup (the Shell starts in the Overview).
    report(hasGlass(Main.panel), 'the top bar has glass');
    // (A monitor change before the tests, like the fractional scale, can
    // take the Shell out of the Overview: be sure it is there.)
    if (!Main.overview.visible) {
        Main.overview.show();
        await waitFor(() => Main.overview.visible && !Main.overview.animationInProgress, 4000);
    }
    report(await waitFor(() => Main.panel.get_effect(EFFECT)?.enabled === false),
        'the top bar glass steps aside in the Overview');
    const overviewGlass = findAll(Main.layoutManager.overviewGroup, a => a.name === 'aero-blur-overview');
    report(overviewGlass.length === Main.layoutManager.monitors.length && overviewGlass.every(hasGlass),
        'the Overview has one glass background per monitor');
    report(hasGlass(Main.overview.dash._background), 'the dash has glass');
    await shoot(out, 'overview');

    Main.overview.hide();
    report(await waitFor(() => !Main.overview.visible && Main.panel.get_effect(EFFECT).enabled),
        'the top bar glass comes back after the Overview');
    report(Main.panel.get_theme_node().get_background_color().alpha === 0, 'the top bar drops its own background');

    report(await startWindow(), 'a test window opened');
    await sleep(1500);
    await shoot(out, 'desktop');

    // --- Quick settings, static.
    quickSettings.open();
    report(await waitFor(() => hasGlass(quickSettings.box)), 'quick settings get glass when opened');
    const submenus = findAll(quickSettings._overlay ?? quickSettings.actor, a => a.has_style_class_name?.('quick-toggle-menu'));
    report(submenus.length > 0 && submenus.every(hasGlass), `quick settings submenus get glass (${submenus.length})`);

    await shoot(out, 'quick-settings-static', rectOf(quickSettings.box));

    // Dynamic: the box pointer must stop drawing offscreen while dynamic.
    const pointer = quickSettings._boxPointer;
    settings.set_string('quick-settings-mode', 'dynamic');
    report(await waitFor(() => pointer.get_offscreen_redirect() === 0 &&
        quickSettings.box.get_effect(EFFECT).mode === 'dynamic'), 'dynamic mode applies to quick settings');
    await shoot(out, 'quick-settings-dynamic', rectOf(quickSettings.box));
    quickSettings.box.queue_redraw();
    report(await waitFor(() => quickSettings.box.get_effect(EFFECT).lastPath?.startsWith('dynamic')),
        'the dynamic glass reads the screen behind it (also in screenshots)');
    settings.set_boolean('liquid-glass', true);
    settings.set_double('liquid-intensity', 1.0);
    await shoot(out, 'quick-settings-liquid', rectOf(quickSettings.box));
    settings.set_string('quick-settings-mode', 'static');
    report(await waitFor(() => pointer.get_offscreen_redirect() === Clutter.OffscreenRedirect.ALWAYS),
        'back to static: the original offscreen drawing is restored');
    await shoot(out, 'quick-settings-static-liquid', rectOf(quickSettings.box));
    settings.set_int('pixelate', 8);
    await shoot(out, 'quick-settings-pixelate', rectOf(quickSettings.box));
    settings.reset('pixelate');
    settings.reset('liquid-glass');
    settings.reset('liquid-intensity');
    quickSettings.close();
    await sleep(400);

    // --- Calendar and a top bar menu.
    dateMenu.open();
    report(await waitFor(() => hasGlass(dateMenu.box)), 'the calendar gets glass');
    await shoot(out, 'calendar', rectOf(dateMenu.box));
    dateMenu.close();
    await sleep(300);

    const menu = new PopupMenu.PopupMenu(Main.panel.statusArea.activities ?? Main.panel, 0.5, St.Side.TOP);
    menu.addMenuItem(new PopupMenu.PopupMenuItem('Aero Blur'));
    menu.addMenuItem(new PopupMenu.PopupMenuItem('Glass menu'));
    Main.uiGroup.add_child(menu.actor);
    menu.open();
    report(await waitFor(() => hasGlass(menu.box)), 'a top bar menu gets glass');
    menu.close();
    menu.destroy();

    // --- Notification banner.
    Main.notify('Aero Blur', 'A notification with glass');
    report(await waitFor(() => Main.messageTray._bannerBin.get_children().some(hasGlass), 5000),
        'notification banners get glass');
    await shoot(out, 'notification', rectOf(Main.messageTray._bannerBin));

    // --- On-screen display.
    Main.osdWindowManager.showAll(new Gio.ThemedIcon({name: 'audio-volume-high-symbolic'}), 'Volume', 0.6, 1);
    report(await waitFor(() => Main.osdWindowManager._osdWindows.some(w => hasGlass(w._hbox))),
        'on-screen displays get glass');
    await shoot(out, 'osd', rectOf(Main.osdWindowManager._osdWindows[0]._hbox));

    // --- Alt+Tab switcher.
    const switcher = new AltTab.WindowSwitcherPopup();
    const shown = switcher.show(false, 'switch-windows', 0);
    report(shown && await waitFor(() => hasGlass(switcher._switcherList)), 'the Alt+Tab switcher gets glass');
    await sleep(400);
    if (shown)
        await shoot(out, 'switcher', rectOf(switcher._switcherList));
    switcher._finish?.(global.get_current_time());
    await sleep(300);

    // --- Workspace switcher.
    const wsPopup = new WorkspaceSwitcherPopup.WorkspaceSwitcherPopup();
    wsPopup.display(0);
    report(await waitFor(() => wsPopup.get_children().some(p => hasGlass(p._list))),
        'the workspace switcher gets glass');
    wsPopup.destroy();

    // --- Dialog.
    const dialog = new ModalDialog.ModalDialog();
    dialog.contentLayout.add_child(new St.Label({text: 'Aero Blur dialog', style: 'font-size: 20pt; padding: 24px;'}));
    dialog.setButtons([{label: 'OK', action: () => dialog.close()}]);
    dialog.open();
    report(await waitFor(() => hasGlass(dialog.dialogLayout._dialog)), 'dialogs get glass');
    report(await waitFor(() => dialog.get_children().some(c => c.name === 'aero-blur-dialog-backdrop' &&
        c.get_effect(EFFECT)?.mode === 'dynamic')), 'the dimmed screen behind a dialog gets dynamic glass');
    await shoot(out, 'dialog', rectOf(dialog.dialogLayout._dialog));
    dialog.close();
    await sleep(500);

    // --- Screenshot UI.
    Main.screenshotUI.open();
    report(await waitFor(() => hasGlass(Main.screenshotUI._panel), 4000), 'the screenshot UI gets glass');
    await sleep(800);
    Main.screenshotUI.close(true);
    await sleep(400);

    // --- App folder.
    Main.overview.showApps();
    await waitFor(() => Main.overview.visible, 3000);
    await sleep(1200);
    const folder = findAll(Main.layoutManager.overviewGroup, a => a instanceof AppDisplay.FolderIcon)[0];
    if (folder) {
        report(hasGlass(folder) && folder.has_style_class_name('aero-blur-glass'),
            'folder tiles in the app grid get glass');
        settings.set_boolean('app-folders-tiles', false);
        report(await waitFor(() => !hasGlass(folder)), 'folder tile glass can be turned off');
        settings.set_boolean('app-folders-tiles', true);
        report(await waitFor(() => hasGlass(folder)), 'folder tile glass comes back');
        folder.open();
        report(await waitFor(() => hasGlass(folder._dialog?._viewBox), 3000), 'app folders get glass');
        report(await waitFor(() => folder._dialog?._viewBox?.get_effect(EFFECT)?.mode === 'dynamic', 3000),
            'an open folder blurs the app grid behind it (dynamic)');
        const behind = () => Main.layoutManager.overviewGroup.get_children()
            .find(c => c.name === 'aero-blur-folder-backdrop');
        report(await waitFor(() => behind()?.get_effect(EFFECT)?.mode === 'dynamic', 3000),
            'the app grid behind an open folder gets dynamic glass');
        await sleep(600);
        const dialogBox = folder._dialog.get_transformed_extents();
        const behindBox = behind()?.get_transformed_extents();
        report(behindBox && behindBox.get_width() === dialogBox.get_width() &&
            behindBox.get_height() === dialogBox.get_height(),
            'the glass behind an open folder covers the whole screen');
        report(!hasGlass(folder._dialog.child), 'no square glass around the open folder');
        report(folder._dialog.background_color.alpha < 204, 'a lighter shade over the blurred grid');
        await shoot(out, 'app-folder');
        folder._dialog.popdown();
    } else {
        info('no app folder in this test session; skipped');
    }
    Main.overview.hide();
    await waitFor(() => !Main.overview.visible, 3000);

    // --- Window list (GNOME's own extension).
    Main.extensionManager.enableExtension('window-list@gnome-shell-extensions.gcampax.github.com');
    report(await waitFor(() => Main.layoutManager.uiGroup.get_children()
        .some(a => a.has_style_class_name?.('bottom-panel') && hasGlass(a)), 5000), 'the window list gets glass');
    await shoot(out, 'window-list');
    Main.extensionManager.disableExtension('window-list@gnome-shell-extensions.gcampax.github.com');

    // --- The ready-made styles, as the Styles page applies them.
    const looks = await import(`file://${Main.extensionManager.lookup(UUID).path}/lib/looks.js`);
    for (const id of ['liquid', 'glass', 'simple']) {
        const look = looks.LOOKS.find(l => l.id === id);
        looks.applyLook(settings, look, id, 'all', look.mode);
        quickSettings.open();
        report(await waitFor(() => quickSettings.box.get_effect(EFFECT)?._style?.['blur-radius'] ===
            looks.lookStyle(look)['blur-radius'] && Main.panel.get_effect(EFFECT)._style['liquid-glass'] ===
            (id === 'liquid')), `the "${id}" style reaches the popups and the top bar`);
        await shoot(out, `look-${id}`, rectOf(quickSettings.box));
        await shoot(out, `look-${id}-desktop`);
        quickSettings.close();
        await sleep(300);
    }
    for (const key of settings.settings_schema.list_keys())
        settings.reset(key);

    // --- The Overview keeps the wallpaper's colors, whatever the style.
    {
        const liquid = looks.LOOKS.find(l => l.id === 'liquid');
        looks.applyLook(settings, liquid, 'liquid', 'all', 'dynamic');
        await sleep(300);
        const overview = findAll(Main.layoutManager.overviewGroup, a => a.name === 'aero-blur-overview')[0];
        const st = overview?.get_effect(EFFECT)?._style;
        report(st && st.brightness <= 1 && st['tint-opacity'] === 0 && st.saturation === 1 && !st['liquid-glass'],
            'the Overview glass never gets lighter or tinted (no color shift when opening it)');
        for (const key of settings.settings_schema.list_keys())
            settings.reset(key);
    }

    // --- Settings from 0.4 move on: popups become dynamic, applied styles
    // get the reading veil.
    {
        const migration = await import(`file://${Main.extensionManager.lookup(UUID).path}/lib/migrate.js`);
        settings.set_int('settings-version', 1);
        settings.set_string('quick-settings-mode', 'static');
        settings.set_string('presets', JSON.stringify([{id: 'look-liquid', name: 'Liquid', style: {'blur-radius': 10}}]));
        migration.migrate(settings);
        const migrated = JSON.parse(settings.get_string('presets'))[0];
        const current = looks.lookStyle(looks.LOOKS.find(l => l.id === 'liquid'));
        report(settings.get_string('quick-settings-mode') === 'dynamic' && 'veil' in migrated.style &&
            migrated.style['blur-radius'] === current['blur-radius'] &&
            settings.get_int('settings-version') === migration.SETTINGS_VERSION,
        'settings from 0.4 are brought up to date');
        for (const key of settings.settings_schema.list_keys())
            settings.reset(key);

        // 0.6 → 0.7: an app folder on the global values follows the popups.
        settings.set_int('settings-version', 3);
        settings.set_string('quick-settings-preset', 'look-glass');
        migration.migrate(settings);
        report(settings.get_string('app-folders-preset') === 'look-glass',
            'app folders take the popups\' style when updating');
        for (const key of settings.settings_schema.list_keys())
            settings.reset(key);
    }

    // --- Readability: every style over a plain white window stays dark
    // enough behind the quick settings for the Shell's white text.
    if (await startWindow('--white')) {
        await sleep(1500);
        const probe = `${GLib.get_user_cache_dir()}/aero-blur-probe.png`;
        const monitor = Main.layoutManager.primaryMonitor;
        const results = [];
        for (const look of looks.LOOKS) {
            looks.applyLook(settings, look, look.id, 'all', 'dynamic');
            quickSettings.open();
            await waitFor(() => quickSettings.box.get_effect(EFFECT)?.lastPath?.startsWith('dynamic'), 3000);
            await sleep(700);
            await saveArea(probe, monitor.x, monitor.y, monitor.width, monitor.height);
            const shot = GdkPixbuf.Pixbuf.new_from_file(probe);
            const k = shot.width / monitor.width;
            const ext = quickSettings.box.get_transformed_extents();
            // A band inside the glass, below the last row of controls (the
            // padding there is where text-free glass shows).
            const x = Math.round((ext.get_x() - monitor.x + 40) * k);
            const y = Math.round((ext.get_y() - monitor.y + ext.get_height() - 16) * k);
            const w = Math.round((ext.get_width() - 80) * k);
            const band = shot.new_subpixbuf(x, y, w, Math.max(1, Math.round(4 * k)));
            const pixels = band.get_pixels();
            let sum = 0;
            let count = 0;
            for (let row = 0; row < band.height; row++) {
                for (let col = 0; col < band.width; col++) {
                    const i = row * band.rowstride + col * band.n_channels;
                    sum += (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255;
                    count++;
                }
            }
            const luma = sum / count;
            results.push(`${look.id}=${luma.toFixed(2)}`);
            report(luma <= 0.55, `"${look.id}" over a white window keeps white text readable (glass brightness ${luma.toFixed(2)})`);
            await shoot(out, `readable-${look.id}`, rectOf(quickSettings.box));
            quickSettings.close();
            await sleep(300);
        }
        info(`glass brightness over white: ${results.join(' ')}`);
        global.display.list_all_windows().find(w => w.get_title() === 'Aero Blur white')?.delete(global.get_current_time());
        await sleep(800);
    }
    for (const key of settings.settings_schema.list_keys())
        settings.reset(key);

    // --- Notification cards in the calendar (a notification was sent above).
    dateMenu.open();
    report(await waitFor(() => findAll(dateMenu.box, a => a.has_style_class_name?.('message')).some(hasGlass), 3000),
        'notification cards in the calendar get glass');
    dateMenu.close();
    await sleep(300);

    // --- Every tint blend and several effect orders compile and draw.
    quickSettings.open();
    await waitFor(() => hasGlass(quickSettings.box));
    const fx = () => quickSettings.box.get_effect(EFFECT);
    let compiled = true;
    for (const blend of ['normal', 'multiply', 'screen', 'overlay', 'soft-light']) {
        settings.set_string('tint-blend', blend);
        for (const order of [['noise', 'tint', 'saturation', 'contrast', 'brightness'],
            ['tint', 'brightness', 'noise', 'contrast', 'saturation']]) {
            settings.set_value('effect-order', new GLib.Variant('as', order));
            quickSettings.box.queue_redraw();
            await sleep(120);
            compiled &&= !fx()._failed && fx()._glassKey === `${order.join(',')}|${blend}`;
        }
    }
    settings.set_boolean('liquid-glass', true);
    settings.set_boolean('liquid-two-sided', false);
    settings.set_string('quick-settings-corners', 'top');
    await sleep(300);
    compiled &&= !fx()._failed && fx()._options.corners.join() === '1,1,0,0';
    report(compiled, 'every tint blend, effect order and corner choice compiles and draws');
    for (const key of ['tint-blend', 'effect-order', 'liquid-glass', 'liquid-two-sided', 'quick-settings-corners'])
        settings.reset(key);

    // --- Damage tracking: a change inside the glass reuses the kept blur.
    settings.set_string('quick-settings-mode', 'dynamic');
    await waitFor(() => fx().lastPath === 'dynamic');
    await sleep(400);
    // Something small changing inside the popup, like a label.
    const inner = findAll(quickSettings.box, a => a instanceof St.Label && a.mapped && a.text)[0];
    inner?.queue_redraw();
    report(await waitFor(() => fx().lastPath === 'dynamic-kept', 2000),
        'a redraw inside the dynamic glass reuses the kept blur');
    settings.reset('quick-settings-mode');

    // --- Picture backgrounds, tiled.
    const picture = `${GLib.get_user_cache_dir()}/aero-blur-test-picture.png`;
    GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(new Uint8Array(64 * 64 * 3).map((_, i) => (i * 7) % 255)),
        GdkPixbuf.Colorspace.RGB, false, 8, 64, 64, 64 * 3).savev(picture, 'png', [], []);
    settings.set_string('quick-settings-image', picture);
    settings.set_string('quick-settings-image-mode', 'tile');
    quickSettings.box.queue_redraw();
    report(await waitFor(() => fx().lastPath === 'image', 4000), 'a tiled picture is drawn as the background');
    settings.reset('quick-settings-image');
    settings.reset('quick-settings-image-mode');
    quickSettings.close();
    await sleep(300);

    // --- Behavior: text contrast, light/dark presets, power saver.
    const panelFx = () => Main.panel.get_effect(EFFECT);
    report(panelFx()._options.lumaMax < 1, 'text contrast guard is on by default (dark style)');
    settings.set_string('text-contrast', 'off');
    report(await waitFor(() => panelFx()._options.lumaMax === 1), 'the text contrast guard can be turned off');
    settings.reset('text-contrast');

    settings.set_string('presets', JSON.stringify([{id: 'dark1', name: 'Dark', style: {'blur-radius': 9}}]));
    settings.set_string('dark-preset', 'dark1');
    settings.set_boolean('follow-scheme', true);
    report(await waitFor(() => panelFx()._style['blur-radius'] === 9), 'the dark style preset applies');
    for (const key of ['presets', 'dark-preset', 'follow-scheme'])
        settings.reset(key);

    const extension = Main.extensionManager.lookup(UUID).stateObj;
    const realPower = extension._power;
    extension._power = {power_saver_enabled: true, disconnectObject() {}};
    settings.set_string('quick-settings-mode', 'dynamic');
    settings.set_string('power-saver', 'static');
    extension._syncAll();
    report(extension._optionsFor('quick-settings').mode === 'static' && extension._styleFor('panel')['liquid-glass'] === false,
        'power saver: dynamic and liquid glass pause');
    settings.set_string('power-saver', 'off');
    report(await waitFor(() => !hasGlass(Main.panel)), 'power saver "off": the glass goes away');
    extension._power = realPower;
    settings.reset('power-saver');
    settings.reset('quick-settings-mode');
    extension._syncAll();
    report(await waitFor(() => hasGlass(Main.panel)), 'after power saver the glass comes back');

    // --- Top bar: a window touching it.
    settings.set_string('panel-proximity', 'solid');
    const win = global.display.list_all_windows().find(w => w.get_title() === 'Aero Blur test');
    win?.move_frame(true, 300, Main.panel.height);
    report(await waitFor(() => panelFx().enabled === false && !Main.panel.has_style_class_name('aero-blur-glass'), 3000),
        'a window touching the top bar makes it solid');
    // Just below the bar, so it stays on screen at any size and scale.
    win?.move_frame(true, 100, Main.panel.height + 60);
    const glassBack = () => panelFx().enabled === true && Main.panel.has_style_class_name('aero-blur-glass');
    let away = await waitFor(glassBack, 3000);
    // On a small screen the window fills it and cannot move away: minimize.
    if (!away && win) {
        win.minimize();
        away = await waitFor(glassBack, 3000);
        win.unminimize();
    }
    report(away, 'the window moving away (or minimized) brings the glass back');
    settings.reset('panel-proximity');

    // --- Overview workspaces: our corner radius.
    settings.set_int('overview-workspace-radius', 7);
    Main.overview.show();
    await waitFor(() => Main.overview.visible && !Main.overview.animationInProgress, 4000);
    await sleep(600);
    const backgrounds = findAll(Main.layoutManager.overviewGroup, a => a.constructor.name.includes('WorkspaceBackground'));
    // The radius is set in wallpaper pixels and divided by how much the
    // workspace is shrunk, so on screen every workspace shows 7 px corners.
    const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
    const radii = backgrounds.map(b => {
        const content = b._bgManager?.backgroundActor?.content;
        const monitor = Main.layoutManager.monitors[b._monitorIndex];
        const ratio = Math.min(1, b.get_allocation_box().get_width() / monitor.width);
        return content.rounded_clip_radius * ratio / scaleFactor;
    });
    report(radii.length > 0 && radii.every(r => Math.abs(r - 7) < 0.05), `workspace previews use our radius (${radii})`);
    settings.reset('overview-workspace-radius');
    Main.overview.hide();
    await waitFor(() => !Main.overview.visible, 4000);

    // --- Another extension can ask for no glass on a widget (aero-blur-skip).
    report(Main.extensionManager.lookup(UUID)?.stateObj?.coexist?.version >= 1,
        'the coexistence contract is published');
    Main.panel.add_style_class_name('aero-blur-skip');
    report(await waitFor(() => !Main.panel.get_effect(EFFECT).enabled &&
        !Main.panel.has_style_class_name('aero-blur-glass')), 'aero-blur-skip pauses the glass');
    Main.panel.remove_style_class_name('aero-blur-skip');
    report(await waitFor(() => Main.panel.get_effect(EFFECT).enabled &&
        Main.panel.has_style_class_name('aero-blur-glass')), 'without aero-blur-skip the glass comes back');

    // --- Other extensions' popups: the aero-blur-surface contract.
    {
        const coexist = Main.extensionManager.lookup(UUID).stateObj.coexist;
        report(coexist.version === 2 && coexist.surfaceClass === 'aero-blur-surface' &&
            coexist.kinds.includes('osd'), 'the surface contract is published');
        const holder = new St.Widget({name: 'test-surface-holder'});
        const hud = new St.BoxLayout({
            style_class: 'test-hud aero-blur-surface aero-blur-kind-osd',
            style: 'background-color: rgba(30,30,33,0.86); border-radius: 24px;',
            x: 200, y: 200, width: 220, height: 150,
        });
        holder.add_child(hud);
        Main.uiGroup.add_child(holder);
        report(await waitFor(() => hud.get_effect(EFFECT)?.enabled), 'a widget with aero-blur-surface gets glass');
        report(hud.get_style()?.includes('transparent'), 'its own background makes way for the glass');
        settings.set_int('osd-radius', 13);
        report(await waitFor(() => hud.get_effect(EFFECT)?._options.radius === 13),
            'it follows the settings of its kind live (radius)');
        settings.set_string('osd-mode', 'static');
        report(await waitFor(() => hud.get_effect(EFFECT)?.mode === 'static'), 'it follows the mode');
        settings.set_boolean('osd-enabled', false);
        report(await waitFor(() => !hud.get_effect(EFFECT) && !hud.get_style()?.includes('transparent')),
            'switching the kind off gives the widget its own look back');
        settings.set_boolean('osd-enabled', true);
        report(await waitFor(() => hud.get_effect(EFFECT)?.enabled), 'switching it on brings the glass back');
        settings.set_int('notifications-radius', 9);
        hud.remove_style_class_name('aero-blur-kind-osd');
        hud.add_style_class_name('aero-blur-kind-notifications');
        report(await waitFor(() => hud.get_effect(EFFECT)?._options.radius === 9), 'a new kind takes its look');
        hud.add_style_class_name('aero-blur-radius-theme');
        hud.style = 'border-radius: 17px;';
        report(await waitFor(() => Math.abs((hud.get_effect(EFFECT)?._options.radius ?? 0) - 17) < 0.5),
            'aero-blur-radius-theme keeps the widget\'s own corner radius');
        hud.remove_style_class_name('aero-blur-surface');
        report(await waitFor(() => !hud.get_effect(EFFECT)), 'removing the class removes the glass');
        hud.add_style_class_name('aero-blur-surface');
        report(await waitFor(() => hud.get_effect(EFFECT)?.enabled), 'adding it again brings the glass back');
        const late = new St.Widget({width: 50, height: 50});
        Main.uiGroup.add_child(late);
        await sleep(100);
        late.add_style_class_name('aero-blur-surface');
        coexist.surface(late);
        report(await waitFor(() => late.get_effect(EFFECT)?.enabled), 'coexist.surface() picks up a class added later');
        // A surface that is already there when Aero Blur starts is found.
        Main.extensionManager.disableExtension(UUID);
        await sleep(400);
        report(!hud.get_effect(EFFECT) && !hud.get_style()?.includes('transparent'),
            'Aero Blur off: the surface keeps its own look, nothing left');
        Main.extensionManager.enableExtension(UUID);
        report(await waitFor(() => hud.get_effect(EFFECT)?.enabled, 4000),
            'Aero Blur on: a surface that was already there gets the glass');
        holder.destroy();
        late.destroy();
        await sleep(200);
        for (const key of ['osd-radius', 'osd-mode', 'notifications-radius'])
            settings.reset(key);
    }

    // --- Per-element settings.
    settings.set_int('panel-radius', 12);
    report(await waitFor(() => Main.panel.get_effect(EFFECT)._options.radius === 12), 'per-element radius applies');
    settings.reset('panel-radius');
    settings.set_string('presets', JSON.stringify([{id: 'p1', name: 'Test', style: {'blur-radius': 7}}]));
    settings.set_string('panel-preset', 'p1');
    report(await waitFor(() => Main.panel.get_effect(EFFECT)._style['blur-radius'] === 7), 'a preset applies to an element');
    settings.set_boolean('panel-custom', true);
    settings.set_value('panel-style', new GLib.Variant('a{sv}', {'blur-radius': new GLib.Variant('i', 66)}));
    report(await waitFor(() => Main.panel.get_effect(EFFECT)._style['blur-radius'] === 66), 'custom values override the preset');
    settings.set_string('panel-image', '/nonexistent/picture.png');
    settings.set_string('tint-color', 'not a color');
    await sleep(500);
    report(hasGlass(Main.panel), 'bad values do not break the glass');
    for (const key of settings.settings_schema.list_keys())
        settings.reset(key);

    settings.set_boolean('panel-enabled', false);
    report(await waitFor(() => !hasGlass(Main.panel) && !Main.panel.has_style_class_name('aero-blur-glass')),
        'switching the top bar off restores it');
    settings.set_boolean('panel-enabled', true);
    report(await waitFor(() => hasGlass(Main.panel)), 'switching it on again brings the glass back');

    // --- Lock screen.
    Main.screenShield.lock(false);
    const lockGlass = () => Main.screenShield._dialog?._backgroundGroup?.get_children().every(
        b => hasGlass(b) && b.get_effect('blur')?.enabled === false);
    report(await waitFor(lockGlass, 6000), 'the lock screen uses the glass');
    // Locking starts with the screen blanked; wake it up like a key press.
    Main.screenShield._wakeUpScreen?.();
    await sleep(1200);
    report(await waitFor(() => Main.screenShield._dialog._backgroundGroup.get_children()
        .every(b => b.get_effect(EFFECT).lastPath === 'static'), 3000), 'the lock screen glass is drawn');
    await shoot(out, 'lockscreen');
    Main.screenShield.deactivate(false);
    await waitFor(() => !Main.screenShield.locked, 5000);
    await sleep(500);

    // --- Monitors change.
    Main.layoutManager.emit('monitors-changed');
    await sleep(500);
    report(findAll(Main.layoutManager.overviewGroup, a => a.name === 'aero-blur-overview').length ===
        Main.layoutManager.monitors.length, 'monitors-changed rebuilds the Overview glass once');

    // --- disable() leaves nothing behind.
    Main.extensionManager.disableExtension(UUID);
    await sleep(300);
    report(glassed().length === 0, 'disable() removes every glass effect');
    report(findAll(global.stage, a => (a.name ?? '').startsWith('aero-blur')).length === 0,
        'disable() removes every actor');
    report(!Main.panel.has_style_class_name('aero-blur-glass') &&
        Main.panel.get_theme_node().get_background_color().alpha > 0, 'disable() restores the top bar style');
    report(Main.panel.get_offscreen_redirect() === Clutter.OffscreenRedirect.ALWAYS,
        'disable() restores offscreen drawing of the top bar');
    quickSettings.open();
    await sleep(300);
    report(!hasGlass(quickSettings.box), 'after disable() popups open without glass');
    quickSettings.close();

    Main.extensionManager.enableExtension(UUID);
    report(await waitFor(() => hasGlass(Main.panel)), 'enable() after disable() works');
    for (let i = 0; i < 5; i++) {
        Main.extensionManager.disableExtension(UUID);
        Main.extensionManager.enableExtension(UUID);
    }
    await sleep(300);
    report(findAll(global.stage, a => a.name === 'aero-blur-backdrops').length === 1 &&
        Main.panel.get_effects().filter(e => e.get_name() === EFFECT).length === 1,
    'five quick disable/enable cycles leave one set of glass');
}

let started = false;

export default class AeroBlurTest extends Extension {
    enable() {
        // Locking the screen disables and enables extensions again; run once.
        if (started)
            return;
        started = true;
        const ext = Main.extensionManager.lookup(UUID);
        const source = Gio.SettingsSchemaSource.new_from_directory(
            GLib.build_filenamev([ext.path, 'schemas']),
            Gio.SettingsSchemaSource.get_default(), false);
        const settings = new Gio.Settings({
            settings_schema: source.lookup('org.gnome.shell.extensions.aero-blur', false),
        });

        const start = async () => {
            const fractional = Number(GLib.getenv('AERO_TEST_FRACTIONAL'));
            if (fractional > 0)
                await useFractionalScale(fractional).catch(e => info(`no fractional scale: ${e.message}`));
            const scenario = GLib.getenv('AERO_TEST_PERF') ? 'perf' : GLib.getenv('AERO_TEST_SCENARIO');
            const job = scenario === 'perf' ? runPerf(settings)
                : scenario === 'compat' ? runCompat(settings)
                    : scenario === 'folders' ? runFolders(settings)
                    : scenario === 'flicker' ? runFlicker(settings)
                    : scenario === 'folder-motion' ? runFolderMotion(settings)
                    : scenario === 'snapshot' ? runSnapshot(settings)
                    : scenario === 'popup-motion' ? runPopupMotion(settings)
                    : scenario === 'siblings' ? runSiblings(settings) : run(settings);
            job.catch(e => report(false, `exception: ${e}\n${e.stack}`))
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
