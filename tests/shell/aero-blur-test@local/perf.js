// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// tests/shell/aero-blur-test@local/perf.js — measures the GNOME Shell
// process with each Aero Blur feature on and off (run by scripts/perf.sh).
//
// CPU: user + system time of this process (/proc/self/stat).
// GPU: render-engine busy time of this process as reported by the kernel's
//      DRM driver (/proc/self/fdinfo, "drm-engine-render"), no root needed.
//
// Two scenes, each measured for a few seconds:
//   still    – quick settings open over a still window: nothing changes.
//   animated – quick settings open over a window that repaints every frame,
//              the worst case for glass (the Shell redraws it every frame).
// Results are printed as "AEROTEST PERF <scene> <variant> cpu=… gpu=…".
// Without the window, results are noise; the Shell must start it first.
// Not packaged.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {UUID, info, sleep, startWindow, waitFor} from './extension.js';

const SECONDS = Number(GLib.getenv('AERO_PERF_SECONDS') || 6);
const TICKS = 100; // USER_HZ on Linux

function readText(path) {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(path)[1]);
    } catch {
        return '';
    }
}

export function cpuSeconds() {
    const stat = readText('/proc/self/stat');
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    return (Number(fields[11]) + Number(fields[12])) / TICKS;
}

export function gpuSeconds() {
    const clients = new Map();
    const dir = Gio.File.new_for_path('/proc/self/fdinfo');
    const children = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
    let child;
    while ((child = children.next_file(null))) {
        const text = readText(`/proc/self/fdinfo/${child.get_name()}`);
        if (!text.includes('drm-engine-render'))
            continue;
        const id = /drm-client-id:\s*(\d+)/.exec(text)?.[1];
        const ns = Number(/drm-engine-render:\s*(\d+)/.exec(text)?.[1] ?? 0);
        if (id)
            clients.set(id, ns);
    }
    children.close(null);
    let total = 0;
    for (const ns of clients.values())
        total += ns;
    return total / 1e9;
}

async function measure(scene, variant) {
    await sleep(1500);
    const cpu0 = cpuSeconds();
    const gpu0 = gpuSeconds();
    const t0 = GLib.get_monotonic_time();
    await sleep(SECONDS * 1000);
    const wall = (GLib.get_monotonic_time() - t0) / 1e6;
    const cpu = (cpuSeconds() - cpu0) / wall * 100;
    const gpu = (gpuSeconds() - gpu0) / wall * 100;
    console.log(`AEROTEST PERF ${scene} ${variant} cpu=${cpu.toFixed(1)}% gpu=${gpu.toFixed(1)}%`);
}

const VARIANTS = [
    ['off', null],
    ['static', {}],
    ['static+liquid', {'liquid-glass': true}],
    ['static+pixelate', {'pixelate': 8}],
    ['dynamic', {'quick-settings-mode': 'dynamic'}],
    ['dynamic+liquid', {'quick-settings-mode': 'dynamic', 'liquid-glass': true}],
];

function apply(settings, values) {
    for (const key of settings.settings_schema.list_keys())
        settings.reset(key);
    for (const [key, value] of Object.entries(values ?? {})) {
        if (typeof value === 'boolean')
            settings.set_boolean(key, value);
        else if (typeof value === 'number')
            settings.set_int(key, value);
        else
            settings.set_string(key, value);
    }
}

async function scene(settings, name) {
    const quickSettings = Main.panel.statusArea.quickSettings.menu;
    for (const [variant, values] of VARIANTS) {
        if (values === null)
            Main.extensionManager.disableExtension(UUID);
        else
            Main.extensionManager.enableExtension(UUID);
        await sleep(500);
        apply(settings, values);
        quickSettings.open();
        await measure(name, variant);
        quickSettings.close();
        await sleep(400);
    }
    Main.extensionManager.enableExtension(UUID);
}

export async function runPerf(settings) {
    Main.overview.hide();
    await waitFor(() => !Main.overview.visible, 3000);
    const animated = GLib.getenv('AERO_PERF_ANIMATED') === '1';
    if (!await startWindow(...(animated ? ['--animate'] : []))) {
        info('the test window did not start; no measurements');
        return;
    }
    await sleep(2000);
    info(`measuring ${SECONDS}s per variant, scene ${animated ? 'animated' : 'still'}`);
    await scene(settings, animated ? 'animated' : 'still');
    apply(settings, null);
}
