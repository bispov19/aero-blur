// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// tests/shell/aero-blur-test@local/compat.js — Aero Blur next to Dash to
// Dock and Dash to Panel (loaded only inside the test Shell by
// scripts/test-compat.sh). Not packaged.

import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {
    EFFECT, UUID, findAll, hasGlass, info, report, shoot, sleep, startWindow, waitFor,
} from './extension.js';

const DASH_TO_DOCK = 'dash-to-dock@micxgx.gmail.com';
const DASH_TO_PANEL = 'dash-to-panel@jderose9.github.com';

const withClass = name => findAll(Main.layoutManager.uiGroup, a => a.has_style_class_name?.(name));
const glassCount = actor => actor.get_effects().filter(e => e.get_name() === EFFECT).length;

export async function runCompat() {
    const out = GLib.getenv('AERO_TEST_OUT');
    const manager = Main.extensionManager;
    // Both are linked into the test Shell; they do not run together.
    manager.disableExtension(DASH_TO_PANEL);
    Main.overview.hide();
    await waitFor(() => !Main.overview.visible, 3000);
    await startWindow();
    await sleep(1000);

    // --- Dash to Dock.
    const dockOn = manager.lookup(DASH_TO_DOCK)?.state === 1;
    info(`Dash to Dock loaded: ${dockOn}`);
    if (dockOn) {
        const docks = () => withClass('dash-background')
            .filter(a => !Main.layoutManager.overviewGroup.contains(a));
        report(await waitFor(() => docks().length > 0 && docks().every(hasGlass), 8000),
            'Dash to Dock: its dock background gets glass');
        report(docks().every(d => glassCount(d) === 1), 'Dash to Dock: exactly one glass per dock');
        await shoot(out, 'dash-to-dock');
        manager.disableExtension(DASH_TO_DOCK);
        await sleep(800);
    }

    // --- Dash to Panel.
    manager.enableExtension(DASH_TO_PANEL);
    const panelOn = await waitFor(() => manager.lookup(DASH_TO_PANEL)?.state === 1, 5000);
    info(`Dash to Panel loaded: ${panelOn}`);
    if (panelOn) {
        const bars = () => withClass('dashtopanelPanel');
        report(await waitFor(() => bars().length > 0 && bars().every(hasGlass), 8000),
            'Dash to Panel: its bars get glass');
        report(!hasGlass(Main.panel), 'Dash to Panel: no second glass on the moved top bar');
        const bar = bars()[0];
        report(bar.get_theme_node().get_background_color().alpha === 0,
            'Dash to Panel: its own background color is see-through while glass is on');
        await shoot(out, 'dash-to-panel');

        manager.disableExtension(UUID);
        await sleep(500);
        report(!hasGlass(bars()[0]) && !(bars()[0].get_style() ?? '').includes('transparent'),
            'Dash to Panel: disabling Aero Blur gives its style back');
        manager.enableExtension(UUID);
        await waitFor(() => bars().every(hasGlass), 5000);

        manager.disableExtension(DASH_TO_PANEL);
        report(await waitFor(() => hasGlass(Main.panel), 5000),
            'Dash to Panel off: the GNOME top bar gets its glass back');
    }
}
