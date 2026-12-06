// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// tests/shell/aero-blur-test@local/folderMotion.js — the app folder glass,
// frame by frame, while a folder opens, changes page and closes, and while
// folders are opened and closed quickly many times. Records which way each
// glass was drawn on every frame, so a frame drawn from a stale or fallback
// picture (a flash, a jump, a ghost) shows up. Not packaged.

import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as AppDisplay from 'resource:///org/gnome/shell/ui/appDisplay.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {EFFECT, findAll, info, report, saveArea, sleep, startWindow, waitFor} from './extension.js';

// The glass behind a folder sits right below its dialog.
const behindOf = dialog => {
    const below = dialog?.get_previous_sibling();
    return below?.name === 'aero-blur-folder-backdrop' ? below : null;
};
const anyBehindShown = () => Main.layoutManager.overviewGroup.get_children()
    .some(c => c.name === 'aero-blur-folder-backdrop' && c.visible);

/** Records every painted frame until stop() is called. */
function recorder(dialog) {
    const frames = [];
    let start = 0;
    const before = global.stage.connect('before-paint', () => {
        start = GLib.get_monotonic_time();
    });
    if (!dialog._viewBox?.get_effect('aero-test-counter')) {
        const Counter = GObject.registerClass(class AeroTestCounter extends Clutter.Effect {
            vfunc_paint(node, ctx, flags) {
                this.painted = (this.painted ?? 0) + 1;
                super.vfunc_paint(node, ctx, flags);
            }
        });
        dialog._viewBox?.add_effect_with_name('aero-test-counter', new Counter());
        dialog.child?.add_effect_with_name('aero-test-counter', new Counter());
        dialog.add_effect_with_name('aero-test-counter', new Counter());
    }
    const counter = dialog._viewBox?.get_effect('aero-test-counter');
    const countC = () => dialog.child?.get_effect('aero-test-counter')?.painted ?? 0;
    const countD = () => dialog.get_effect('aero-test-counter')?.painted ?? 0;
    const glass = dialog._viewBox?.get_effect(EFFECT);
    let calls = 0;
    let why = '';
    if (glass && !glass._aeroCounted) {
        glass._aeroCounted = true;
        const paint = glass._paintGlass.bind(glass);
        glass._paintGlass = (node, ctx, actor) => {
            calls++;
            const lender = glass._options.borrow?.();
            why = lender ? `L${lender._frozen ? 'f' : 'n'}` : 'nolender';
            return paint(node, ctx, actor);
        };
        glass._calls = () => [calls, why];
    }
    const after = global.stage.connect('after-paint', () => {
        const box = dialog._viewBox;
        const folder = box?.get_effect(EFFECT);
        const behind = behindOf(dialog);
        frames.push({
            ms: (GLib.get_monotonic_time() - start) / 1000,
            folder: folder?.lastPath ?? '-',
            behind: behind?.get_effect(EFFECT)?.lastPath ?? '-',
            opacity: dialog.child?.opacity,
            scale: dialog.child?.scale_x?.toFixed(2),
            behindOpacity: behind?.opacity,
            extra: `v${counter?.painted ?? 0} c${countC()} d${countD()} ${folder?._calls?.().join(':') ?? ''} ${box?.mapped ? 'M' : 'm'}${folder?.enabled ? 'E' : 'e'}${folder?._failed ? 'F' : ''}p${box?.get_paint_opacity()}`,
        });
        if (folder)
            folder.lastPath = '·';
        const b = behind?.get_effect(EFFECT);
        if (b)
            b.lastPath = '·';
    });
    return {
        frames,
        stop() {
            global.stage.disconnect(before);
            global.stage.disconnect(after);
        },
    };
}

function summary(label, frames) {
    const paths = {};
    for (const f of frames) {
        const key = `${f.folder}/${f.behind}`;
        paths[key] = (paths[key] ?? 0) + 1;
    }
    const slow = frames.filter(f => f.ms > 8).length;
    const worst = Math.max(0, ...frames.map(f => f.ms)).toFixed(1);
    info(`${label}: ${frames.length} frames, paths ${JSON.stringify(paths)}, paint CPU worst ${worst} ms, >8 ms: ${slow}`);
    info(`${label} first frames: ${frames.slice(0, 14).map(f =>
        `[${f.folder}/${f.behind} ${f.extra} o${f.opacity} s${f.scale} b${f.behindOpacity} ${f.ms.toFixed(1)}ms]`).join(' ')}`);
    return frames;
}

// A folder with many apps, so it has more than one page.
function makeBigFolder() {
    const apps = Gio.AppInfo.get_all().filter(a => a.should_show()).map(a => a.get_id()).slice(0, 30);
    const folders = new Gio.Settings({schema_id: 'org.gnome.desktop.app-folders'});
    const children = folders.get_strv('folder-children');
    if (!children.includes('AeroBlurTest'))
        folders.set_strv('folder-children', [...children, 'AeroBlurTest']);
    const folder = Gio.Settings.new_with_path('org.gnome.desktop.app-folders.folder',
        '/org/gnome/desktop/app-folders/folders/AeroBlurTest/');
    folder.set_string('name', 'Aero Blur test');
    folder.set_strv('apps', apps);
    return apps.length;
}

// Stills of the animation: every animation is slowed down (GNOME's own
// "slow down animations" factor) and the screen is captured along the way,
// like stepping through a screen recording frame by frame.
const SLOW = 40;

async function stills(out, name, start, length) {
    const settings = St.Settings.get();
    const before = settings.slow_down_factor;
    settings.slow_down_factor = SLOW;
    const monitor = Main.layoutManager.primaryMonitor;
    start();
    const step = length * SLOW / 8;
    for (let i = 1; i <= 8; i++) {
        await sleep(step);
        await saveArea(`${out}/${name}-${i}.png`, monitor.x, monitor.y, monitor.width, monitor.height);
    }
    settings.slow_down_factor = before;
    await sleep(length * SLOW);
}

export async function runFolderMotion() {
    info(`big folder with ${makeBigFolder()} apps`);
    await startWindow();
    await sleep(800);
    Main.overview.show();
    await waitFor(() => Main.overview.visible, 3000);
    Main.overview.dash.showAppsButton.checked = true;
    await sleep(1500);
    const folders = findAll(Main.layoutManager.overviewGroup, a => a instanceof AppDisplay.FolderIcon);
    const folder = folders.find(f => f._folder?.get_string('name') === 'Aero Blur test') ?? folders[0];
    if (!folder) {
        info('no folder');
        return;
    }
    // Every folder opens once first (its dialog is built then), so the
    // counts below compare like with like.
    for (const f of folders) {
        f.open();
        await sleep(700);
        f._dialog.popdown();
        await sleep(600);
    }

    const dialog = folder._dialog;
    let rec = recorder(dialog);
    folder.open();
    await sleep(700);
    rec.stop();
    const opening = summary('open', rec.frames);

    // Stills of the animation (when pictures are asked for): the folder's
    // own animation is frozen at given points and the screen captured, like
    // stepping through a screen recording frame by frame.
    const out = GLib.getenv('AERO_TEST_OUT');
    if (out) {
        dialog.popdown();
        await sleep(800);
        // A folder on the page shown, so it zooms from its tile.
        const shown = folders.find(f => f.mapped && f !== folder) ?? folder;
        await stills(out, 'open', () => shown.open(), 300);
        await sleep(500);
        await stills(out, 'close', () => shown._dialog.popdown(), 240);
        await sleep(500);
        folder.open();
        await sleep(800);
    }

    rec = recorder(dialog);
    const view = dialog._view;
    if (view?._grid?.nPages > 1) {
        for (const page of [1, 0, 1, 0]) {
            view.goToPage(page);
            await sleep(450);
        }
    } else {
        info('the folder has one page; page change not measured');
    }
    rec.stop();
    const paging = summary('pages', rec.frames);

    const chain = [];
    for (let a = dialog._viewBox; a && a !== global.stage; a = a.get_parent())
        chain.push(`${a.constructor.name}(${a.style_class ?? a.name ?? ''}):${a.get_offscreen_redirect()}`);
    info(`redirects: ${chain.slice(0, 6).join(' < ')}`);
    rec = recorder(dialog);
    dialog.popdown();
    await sleep(700);
    rec.stop();
    const closing = summary('close', rec.frames);

    const stale = frames => frames.filter(f => f.folder === 'static-fallback' || f.behind === 'static-fallback').length;
    report(stale(opening) + stale(closing) + stale(paging) === 0,
        'the folder glass never falls back to a stale or wallpaper picture while it moves');
    // Drawn on every frame while it can be seen (Clutter used to drop the
    // shrinking folder half way through closing).
    const dropped = frames => frames.filter(f => f.opacity > 0 && f.opacity < 255 && f.folder === '·').length;
    report(dropped(opening) <= 1, `opening: the folder glass is drawn on every visible frame (${dropped(opening)} missed)`);
    report(dropped(closing) === 0, `closing: the folder is drawn until it is gone (${dropped(closing)} missed)`);
    const blurs = frames => frames.filter(f => f.folder === 'dynamic').length +
        frames.filter(f => f.behind === 'dynamic').length;
    report(blurs(opening) <= 2, `opening: the grid behind is blurred once, not every frame (${blurs(opening)})`);
    report(blurs(paging) === 0 && paging.length > 0, `page change: no blur at all, the glass stays (${blurs(paging)})`);
    report(blurs(closing) === 0, `closing: no blur at all (${blurs(closing)})`);
    // One clock: the blur behind shows exactly as much as the content.
    const apart = opening.filter(f => typeof f.opacity === 'number' && typeof f.behindOpacity === 'number' &&
        Math.abs(f.opacity - f.behindOpacity) > 3).length;
    report(apart === 0, `opening: the blur behind and the folder move together (${apart} frames apart)`);

    // Quick: open and close 20 times, also before the animation ends.
    const actorsBefore = findAll(global.stage, () => true).length;
    const effectsBefore = findAll(global.stage, a => Boolean(a.get_effect(EFFECT))).length;
    for (let i = 0; i < 20; i++) {
        const f = folders[i % folders.length];
        f.open();
        await sleep(i % 2 ? 60 : 150);
        f._dialog?.popdown();
        await sleep(i % 3 ? 40 : 120);
    }
    await sleep(1200);
    const open = folders.filter(f => f._dialog?._isOpen).length;
    report(open === 0, `after 20 quick open/close: no folder stuck open (${open})`);
    report(!anyBehindShown(), 'after 20 quick open/close: nothing left over the grid');
    const actorsAfter = findAll(global.stage, () => true).length;
    const effectsAfter = findAll(global.stage, a => Boolean(a.get_effect(EFFECT))).length;
    info(`actors ${actorsBefore} → ${actorsAfter}, glass ${effectsBefore} → ${effectsAfter}`);
    report(actorsAfter - actorsBefore <= folders.length * 2 && effectsAfter - effectsBefore <= folders.length * 2,
        'after 20 quick open/close: no growing pile of actors or glass');

    // Open a folder and leave the Overview at once.
    folder.open();
    await sleep(100);
    Main.overview.hide();
    await waitFor(() => !Main.overview.visible, 3000);
    await sleep(500);
    report(!dialog._isOpen && !anyBehindShown(), 'leaving the Overview with a folder opening leaves nothing behind');

    // Entering the Overview: the blurred background fades in with it.
    await sleep(600);
    const bg = Main.layoutManager.overviewGroup.get_children().find(c => c.name === 'aero-blur-overview');
    const seen = [];
    const id = global.stage.connect('after-paint', () => seen.push(bg?.opacity));
    Main.overview.show();
    await sleep(700);
    global.stage.disconnect(id);
    const steps = new Set(seen.filter(o => o > 0 && o < 255)).size;
    info(`Overview background opacity by frame: ${seen.join(' ')}`);
    report(steps >= 4, `entering the Overview: the blurred background fades in (${steps} steps)`);
    Main.overview.hide();
    await waitFor(() => !Main.overview.visible, 3000);
}
