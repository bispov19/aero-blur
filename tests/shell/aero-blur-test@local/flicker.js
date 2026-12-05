// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// tests/shell/aero-blur-test@local/flicker.js — opens and closes the app grid
// and a folder several times and checks that the glass never disappears for
// a frame: no blurred wallpaper is made again while it is in use, and every
// glass on screen has its picture ready when it is drawn. Not packaged.

import GLib from 'gi://GLib';

import * as AppDisplay from 'resource:///org/gnome/shell/ui/appDisplay.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {EFFECT, UUID, findAll, info, report, shoot, sleep, startWindow, waitFor} from './extension.js';

export async function runFlicker() {
    const out = GLib.getenv('AERO_TEST_OUT');
    const registry = Main.extensionManager.lookup(UUID).stateObj._registry;
    let made = 0;
    let destroyed = 0;
    const acquire = registry.acquireWallpaper.bind(registry);
    registry.acquireWallpaper = (monitor, radius) => {
        const before = registry._wallpapers.size;
        const backdrop = acquire(monitor, radius);
        if (registry._wallpapers.size > before) {
            made++;
            const destroy = backdrop.destroy.bind(backdrop);
            backdrop.destroy = () => {
                destroyed++;
                destroy();
            };
        }
        return backdrop;
    };

    // Glass that was asked to draw but had nothing to draw yet.
    let empty = 0;
    let wholeAsks = 0;
    const watch = () => {
        for (const actor of findAll(global.stage, a => Boolean(a.get_effect(EFFECT)))) {
            const effect = actor.get_effect(EFFECT);
            if (effect._aeroWatched)
                continue;
            effect._aeroWatched = true;
            const wholeSoon = effect._repaintWholeSoon.bind(effect);
            effect._repaintWholeSoon = target => {
                wholeAsks++;
                wholeSoon(target);
            };
            const repaintSoon = effect._repaintSoon.bind(effect);
            effect._repaintSoon = () => {
                if (actor.mapped)
                    empty++;
                repaintSoon();
            };
        }
    };

    await startWindow();
    await sleep(800);
    for (let round = 0; round < 4; round++) {
        Main.overview.show();
        await waitFor(() => Main.overview.visible, 3000);
        Main.overview.dash.showAppsButton.checked = true;
        for (let i = 0; i < 12; i++) {
            watch();
            await sleep(40);
        }
        await sleep(600);
        const folder = findAll(Main.layoutManager.overviewGroup, a => a instanceof AppDisplay.FolderIcon)[0];
        folder?.open();
        for (let i = 0; i < 10; i++) {
            watch();
            await sleep(40);
        }
        // An open folder that sits still: the glass must not keep asking
        // for redraws (that is a loop that makes the screen flicker).
        await sleep(600);
        const asked = wholeAsks;
        await sleep(1500);
        report(wholeAsks - asked <= 2, `a still open folder is not redrawn over and over (${wholeAsks - asked} asks)`);
        if (round === 0)
            await shoot(out, 'flicker-folder');
        folder?._dialog?.popdown();
        await sleep(500);
        Main.overview.hide();
        await waitFor(() => !Main.overview.visible, 3000);
        await sleep(400);
    }
    info(`wallpaper blurs made=${made} destroyed=${destroyed} glass-without-picture=${empty}`);
    report(made <= 2 && destroyed === 0, 'the blurred wallpaper is made once and kept while the grid opens and closes');
    report(empty === 0, 'no glass is drawn empty while the grid and folders open');
}
