// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// tests/shell/aero-blur-test@local/folders.js — the app grid and its folders:
// pictures of the grid, of a folder while it opens and once it is open.
// Not packaged.

import GLib from 'gi://GLib';

import * as AppDisplay from 'resource:///org/gnome/shell/ui/appDisplay.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {EFFECT, findAll, info, shoot, sleep, startWindow, waitFor} from './extension.js';

export async function runFolders() {
    const out = GLib.getenv('AERO_TEST_OUT');
    await startWindow();
    await sleep(800);
    Main.overview.show();
    await waitFor(() => Main.overview.visible, 3000);
    await sleep(1200);
    await shoot(out, 'f0-overview');
    Main.overview.dash.showAppsButton.checked = true;
    await sleep(1500);
    await shoot(out, 'f1-grid');
    for (const p of Main.layoutManager.overviewGroup.get_children().filter(c => c.name === 'aero-blur-overview')) {
        const e = p.get_effect(EFFECT);
        info(`overview glass path=${e?.lastPath} blur=${e?._style?.['blur-radius']} bright=${e?._style?.brightness} visible=${p.visible} mapped=${p.mapped} index=${Main.layoutManager.overviewGroup.get_children().indexOf(p)}`);
    }
    info(`overviewGroup children: ${Main.layoutManager.overviewGroup.get_children().map(c => c.name ?? c.constructor.name).join(', ')}`);
    const folder = findAll(Main.layoutManager.overviewGroup, a => a instanceof AppDisplay.FolderIcon)[0];
    if (!folder) {
        info('no folder');
        return;
    }
    folder.open();
    await sleep(120);
    await shoot(out, 'f2-opening');
    await sleep(1200);
    await shoot(out, 'f3-open');
    const dialog = folder._dialog;
    const behind = Main.layoutManager.overviewGroup.get_children().find(c => c.name === 'aero-blur-folder-backdrop');
    for (const actor of [dialog, dialog.child, dialog._viewBox, behind]) {
        const effect = actor?.get_effect(EFFECT);
        const ext = actor?.get_transformed_extents();
        info(`${actor?.constructor?.name} ${actor?.style_class} glass=${Boolean(effect)} path=${effect?.lastPath} ` +
            `box=${ext?.get_x()},${ext?.get_y()} ${ext?.get_width()}x${ext?.get_height()} alloc=${actor?.width}x${actor?.height} opacity=${actor?.opacity}`);
    }
    dialog.popdown();
    await sleep(1200);
    await shoot(out, 'f4-closed');
}
