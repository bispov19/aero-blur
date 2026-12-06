// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// tests/shell/aero-blur-test@local/snapshot.js — shows the frozen blur behind
// an open app folder on its own (the folder hidden), to look at what it was
// made from. Not packaged.

import GLib from 'gi://GLib';

import * as AppDisplay from 'resource:///org/gnome/shell/ui/appDisplay.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {EFFECT, findAll, info, shoot, sleep, startWindow, waitFor} from './extension.js';

export async function runSnapshot() {
    const out = GLib.getenv('AERO_TEST_OUT');
    await startWindow();
    await sleep(800);
    Main.overview.show();
    await waitFor(() => Main.overview.visible, 3000);
    Main.overview.dash.showAppsButton.checked = true;
    await sleep(1500);
    const folder = findAll(Main.layoutManager.overviewGroup, a => a instanceof AppDisplay.FolderIcon && a.mapped)[0];
    for (let round = 0; round < 2; round++) {
        folder.open();
        await sleep(900);
        const dialog = folder._dialog;
        const behind = dialog.get_previous_sibling();
        info(`round ${round}: behind ${behind?.name} path ${behind?.get_effect(EFFECT)?.lastPath}`);
        dialog.child.visible = false;
        dialog.background_color = dialog.background_color.copy?.() ?? dialog.background_color;
        await shoot(out, `snapshot-${round}`);
        dialog.child.visible = true;
        dialog.popdown();
        await sleep(900);
    }
}
