// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// tests/shell/aero-blur-test@local/popupMotion.js — popups with glass, frame
// by frame, while they open and close: which way the glass was drawn on each
// frame, whether its buffers were made again, the paint time, and the CPU and
// GPU used over many quick open/close cycles. Not packaged.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {EFFECT, findAll, info, report, sleep, startWindow} from './extension.js';
import {cpuSeconds, gpuSeconds} from './perf.js';

const glasses = () => findAll(Main.uiGroup, a => Boolean(a.get_effect(EFFECT)?.enabled) && a.mapped)
    .map(a => a.get_effect(EFFECT));

function recorder() {
    const frames = [];
    let start = 0;
    const seen = new Map();
    const before = global.stage.connect('before-paint', () => {
        start = GLib.get_monotonic_time();
    });
    const after = global.stage.connect('after-paint', () => {
        const paths = [];
        let made = 0;
        for (const effect of glasses()) {
            if (effect.get_actor() === Main.panel)
                continue;
            paths.push(effect.lastPath ?? '-');
            effect.lastPath = '·';
            const buffers = [effect._background, effect._small, effect._mask, effect._blurred];
            const old = seen.get(effect);
            if (old && buffers.some((b, i) => b && b !== old[i]))
                made++;
            seen.set(effect, buffers);
        }
        frames.push({ms: (GLib.get_monotonic_time() - start) / 1000, paths: paths.join('+') || '-', made});
    });
    return {
        frames,
        stop() {
            global.stage.disconnect(before);
            global.stage.disconnect(after);
        },
    };
}

const POPUPS = {
    'quick settings': {
        open: () => Main.panel.statusArea.quickSettings.menu.open(true),
        close: () => Main.panel.statusArea.quickSettings.menu.close(true),
    },
    calendar: {
        open: () => Main.panel.statusArea.dateMenu.menu.open(true),
        close: () => Main.panel.statusArea.dateMenu.menu.close(true),
    },
    osd: {
        open: () => Main.osdWindowManager.show(Gio.ThemedIcon.new('audio-volume-medium-symbolic'), null,
            {[Main.layoutManager.primaryIndex]: {level: 0.4, maxLevel: 1}}),
        close: () => Main.osdWindowManager.hideAll?.(),
    },
};

async function measure(name, popup) {
    // Warm up (first opening builds the popup and its glass).
    popup.open();
    await sleep(600);
    popup.close();
    await sleep(600);

    const rec = recorder();
    popup.open();
    await sleep(500);
    const opening = rec.frames.splice(0);
    popup.close();
    await sleep(500);
    const closing = rec.frames.splice(0);
    rec.stop();

    const summary = (label, frames) => {
        const paths = {};
        for (const f of frames)
            paths[f.paths] = (paths[f.paths] ?? 0) + 1;
        const made = frames.reduce((n, f) => n + f.made, 0);
        const worst = Math.max(0, ...frames.map(f => f.ms));
        info(`${name} ${label}: ${frames.length} frames, buffers made ${made}, paint worst ${worst.toFixed(1)} ms, paths ${JSON.stringify(paths)}`);
        return {made, blurs: frames.filter(f => f.paths.includes('dynamic') && !f.paths.includes('dynamic-kept')).length};
    };
    const o = summary('open', opening);
    const c = summary('close', closing);

    // Many quick cycles: CPU and GPU used.
    const cpu0 = cpuSeconds();
    const gpu0 = gpuSeconds();
    const t0 = GLib.get_monotonic_time();
    for (let i = 0; i < 12; i++) {
        popup.open();
        await sleep(i % 3 ? 90 : 300);
        popup.close();
        await sleep(i % 2 ? 60 : 250);
    }
    await sleep(500);
    const wall = (GLib.get_monotonic_time() - t0) / 1e6;
    const cpu = (cpuSeconds() - cpu0) / wall * 100;
    const gpu = (gpuSeconds() - gpu0) / wall * 100;
    info(`AEROPERF ${name}: cpu=${cpu.toFixed(1)}% gpu=${gpu.toFixed(1)}% over ${wall.toFixed(1)} s of quick open/close`);
    return {o, c};
}

export async function runPopupMotion() {
    await startWindow();
    await sleep(1200);
    Main.overview.hide();
    await sleep(800);
    const results = {};
    for (const [name, popup] of Object.entries(POPUPS))
        results[name] = await measure(name, popup);
    const effects = findAll(global.stage, a => Boolean(a.get_effect(EFFECT))).length;
    info(`glass effects on stage after all cycles: ${effects}`);
    for (const [name, r] of Object.entries(results)) {
        report(r.o.made === 0 && r.c.made === 0,
            `${name}: no glass buffer is made again while it opens or closes (${r.o.made}+${r.c.made})`);
        report(r.o.blurs <= 1 && r.c.blurs <= 1,
            `${name}: at most one blur per opening and closing, not one per frame (${r.o.blurs}+${r.c.blurs})`);
    }
}
