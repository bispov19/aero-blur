// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// tests/shell/aero-blur-test@local/siblings.js — Aero Blur next to the
// author's other extensions, Orla Dock and AeroTask (linked into the test
// Shell by scripts/test-siblings.sh). Not packaged.
//
// Checks that every surface has exactly one glass (never Aero Blur's glass
// on top of the glass Orla Dock or AeroTask draw themselves), that the
// surfaces they leave plain get Aero Blur's glass, and that turning any of
// them off and on again in any order leaves nothing behind.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {EFFECT, UUID, findAll, hasGlass, info, report, shoot, sleep, startWindow, waitFor} from './extension.js';

export const ORLA = 'orla-dock@viniciusbispo19';
export const AEROTASK = 'aerotask@bispov19';

const OWN_GLASS = /orla|aerotask|farol/i;

function describe(actor) {
    return `${actor.constructor.name}(${actor.name ?? ''}${actor.style_class ? ` .${actor.style_class}` : ''})`;
}

/** The extension that made an actor or one of its parents, if any. */
function ownerOf(actor) {
    for (let a = actor; a; a = a.get_parent()) {
        const id = `${a.name ?? ''} ${a.style_class ?? ''}`;
        if (/orla/i.test(id) || a._orlaOwned)
            return 'orla';
        if (/aerotask|farol/i.test(id))
            return 'aerotask';
    }
    return '';
}

/** Glass of another extension on this actor or around it. */
function otherGlass(actor) {
    const found = [];
    for (let a = actor, depth = 0; a && depth < 6; a = a.get_parent(), depth++) {
        for (const effect of a.get_effects()) {
            // A switched-off effect draws nothing: it is not a second glass.
            if (effect.get_name() === EFFECT || !effect.enabled)
                continue;
            const name = `${effect.constructor.name} ${effect.get_name() ?? ''}`;
            if (/blur|glass/i.test(name) || OWN_GLASS.test(name))
                found.push(`${describe(a)}:${name}`);
        }
    }
    for (const child of findAll(actor, c => c !== actor)) {
        for (const effect of child.get_effects()) {
            const name = `${effect.constructor.name} ${effect.get_name() ?? ''}`;
            if (effect.enabled && effect.get_name() !== EFFECT && (/blur|glass/i.test(name) || OWN_GLASS.test(name)))
                found.push(`${describe(child)}:${name}`);
        }
    }
    return found;
}

// Glass that is drawn: attached, switched on (not paused by aero-blur-skip)
// and on screen.
const drawn = actor => Boolean(actor?.get_effect(EFFECT)?.enabled);
const glassed = () => findAll(global.stage, a => drawn(a) && a.mapped);

function audit(label) {
    let doubles = 0;
    for (const actor of glassed()) {
        const owner = ownerOf(actor);
        const others = otherGlass(actor);
        if (owner || others.length)
            info(`${label}: Aero Blur glass on ${describe(actor)} owner=${owner || '-'} other=${others.join(' | ') || '-'}`);
        if (others.length)
            doubles++;
    }
    report(doubles === 0, `${label}: no glass on top of another extension's glass`);
}

async function openEach(out) {
    const area = Main.panel.statusArea;
    for (const [name, button] of Object.entries(area)) {
        const menu = button?.menu;
        if (!menu?.open || !button.mapped)
            continue;
        try {
            menu.open(false);
        } catch (e) {
            info(`could not open ${name}: ${e.message}`);
            continue;
        }
        await sleep(600);
        if (menu.isOpen) {
            audit(`menu ${name}`);
            await shoot(out, `s-menu-${name.replace(/[^\w-]/g, '_')}`);
        }
        menu.close(false);
        await sleep(300);
    }
}

// Orla Dock's own menus (right click on a dock icon): Orla Dock draws their
// glass itself (following this extension's "Other menus" style when its
// material follows Aero Blur) and marks them aero-blur-skip: one glass only.
async function orlaMenu(out) {
    const orla = Main.extensionManager.lookup(ORLA);
    const dock = orla?.stateObj?._manager?.docks?.[0];
    const item = dock ? [...dock._items.values()].find(i => i.app) : null;
    if (!item) {
        info('Orla Dock: no app icon to open a menu on; skipped');
        return;
    }
    const {AppMenu} = await import(`file://${orla.path}/lib/appMenu.js`);
    dock.openMenu(item, new AppMenu(item));
    await sleep(700);
    const box = dock._menu?.box;
    // Aero Blur keeps its effect on a skipped widget, switched off, ready to come
    // back if the class goes away: what counts is that only one glass is ON.
    const on = box?.get_effects().filter(e => e.enabled && /glass/i.test(e.get_name() ?? '')) ?? [];
    // With Orla Dock's glass on, its own (aero-blur-skip); with it off, Aero Blur's.
    const orlaOn = orla.stateObj.getSettings().get_boolean('blur-enabled');
    const want = orlaOn ? 'orla-surface-glass' : EFFECT;
    report(Boolean(box) && on.length === 1 && on[0].get_name() === want,
        `Orla Dock: its app menu has one glass, ${orlaOn ? 'Orla Dock\'s' : 'Aero Blur\'s'} (${on.map(e => e.get_name())})`);
    if (!orlaOn) {
        dock._menu?.close();
        await sleep(400);
        orla.stateObj.getSettings().set_boolean('blur-enabled', true);
        await sleep(600);
        dock.openMenu(item, new AppMenu(item));
        await sleep(700);
        const again = dock._menu?.box?.get_effects().filter(e => e.enabled && /glass/i.test(e.get_name() ?? '')) ?? [];
        report(again.length === 1 && again[0].get_name() === 'orla-surface-glass',
            `Orla Dock glass on: its app menu has one glass, Orla Dock's (${again.map(e => e.get_name())})`);
        orla.stateObj.getSettings().reset('blur-enabled');
    }
    audit('Orla Dock menu');
    await shoot(out, 's-orla-menu');
    dock._menu?.close();
    await sleep(500);
}

// AeroTask (contract version 2, INTEGRATION.md): with Aero Blur running it
// draws no glass of its own. Its "glass" bar style and its Farol menus get
// Aero Blur's glass; only the bar styles that are not glass ("black",
// "transparent") put "aero-blur-skip" and Aero Blur steps back.
async function aeroTaskContract(settings) {
    const task = Main.extensionManager.lookup(AEROTASK);
    if (task?.state !== 1) {
        info('AeroTask is not running; contract skipped');
        return;
    }
    const taskSettings = task.stateObj.getSettings();
    const before = {style: taskSettings.get_string('panel-style'), farol: taskSettings.get_boolean('farol-menus')};
    const panelOn = settings.get_boolean('panel-enabled');
    settings.set_boolean('panel-enabled', true);
    await sleep(500);

    taskSettings.set_string('panel-style', 'glass');
    report(await waitFor(() => !Main.panel.has_style_class_name('aero-blur-skip') &&
        Main.panel.get_effect(EFFECT)?.enabled && !task.stateObj._panelLook?._glass),
    'AeroTask bar "glass": Aero Blur glass, none of its own');
    for (const style of ['black', 'transparent']) {
        taskSettings.set_string('panel-style', style);
        report(await waitFor(() => Main.panel.has_style_class_name('aero-blur-skip') &&
            !Main.panel.get_effect(EFFECT)?.enabled && !Main.panel.has_style_class_name('aero-blur-glass')),
        `AeroTask bar "${style}": Aero Blur steps back`);
    }
    taskSettings.set_string('panel-style', 'gnome');
    report(await waitFor(() => !Main.panel.has_style_class_name('aero-blur-skip') &&
        Main.panel.get_effect(EFFECT)?.enabled), 'AeroTask bar "gnome": the bar gets Aero Blur glass');

    // Turning the Farol look on or off rebuilds AeroTask's bar: look the
    // clock up again each time.
    const clockMenu = () => Main.panel.statusArea['aerotask-menu-clock']?.menu ?? null;
    const tryMenu = async (farol, expectSkip, text) => {
        taskSettings.set_boolean('farol-menus', farol);
        await sleep(1200);
        const menu = clockMenu();
        if (!menu) {
            info(`AeroTask clock not found (${text}); skipped`);
            return;
        }
        menu.open(false);
        await sleep(800);
        const box = menu.box;
        report(box.has_style_class_name('aero-blur-skip') === expectSkip &&
            Boolean(box.get_effect(EFFECT)?.enabled) === !expectSkip, text);
        menu.close(false);
        await sleep(400);
    };
    await tryMenu(true, false, 'AeroTask Farol menus: Aero Blur glass, none of its own');
    await tryMenu(false, false, 'AeroTask plain menus: Aero Blur glass');

    taskSettings.set_string('panel-style', before.style);
    taskSettings.set_boolean('farol-menus', before.farol);
    settings.set_boolean('panel-enabled', panelOn);
    await sleep(500);
}

// AeroTask's own volume HUD, with the classes INTEGRATION.md asks AeroTask
// to add (put on here, as AeroTask does not have them yet).
async function aeroTaskHud(out) {
    const manager = Main.extensionManager;
    const findHud = () => findAll(Main.uiGroup, a => a.has_style_class_name?.('aerotask-hud'))[0];
    // The classes INTEGRATION.md asks AeroTask to add (put on here, as
    // AeroTask does not have them yet).
    const mark = hud => {
        hud.add_style_class_name('aero-blur-surface');
        hud.add_style_class_name('aero-blur-kind-osd');
        manager.lookup(UUID).stateObj.coexist?.surface(hud);
    };
    const show = () => Main.osdWindowManager.show(Gio.ThemedIcon.new('audio-volume-medium-symbolic'), null,
        {[Main.layoutManager.primaryIndex]: {level: 0.56, maxLevel: 1}});
    let hud = findHud();
    if (!hud) {
        info('AeroTask HUD not found; skipped');
        return;
    }
    mark(hud);
    show();
    await sleep(500);
    report(hud.visible && hud.get_effect(EFFECT)?.enabled, 'AeroTask volume HUD: Aero Blur glass with the OSD style');
    await shoot(out, 's-aerotask-hud');
    await sleep(1800);

    // Turning Aero Blur off and on: GNOME also turns off and on again the
    // extensions enabled after it (AeroTask builds a new HUD).
    manager.disableExtension(UUID);
    await sleep(500);
    hud = findHud();
    report(!hud || !hud.get_effect(EFFECT), 'Aero Blur off: no glass left on the HUD');
    manager.enableExtension(UUID);
    await waitFor(() => manager.lookup(UUID)?.state === 1 && manager.lookup(AEROTASK)?.state === 1, 4000);
    await sleep(500);
    hud = findHud();
    if (hud) {
        mark(hud);
        show();
        report(await waitFor(() => hud.get_effect(EFFECT)?.enabled, 3000), 'Aero Blur on again: the HUD gets the glass');
        await sleep(2000);
    }
}

export async function runSiblings(settings) {
    const out = GLib.getenv('AERO_TEST_OUT');
    const manager = Main.extensionManager;
    for (const uuid of [ORLA, AEROTASK])
        info(`${uuid} state=${manager.lookup(uuid)?.state}`);
    Main.overview.hide();
    await waitFor(() => !Main.overview.visible, 3000);
    await startWindow('--white');
    await sleep(2500);

    audit('desktop');
    await shoot(out, 's-desktop');
    report(!drawn(Main.panel) || manager.lookup(AEROTASK)?.state !== 1 ||
        !Main.panel.has_style_class_name('aero-blur-skip'),
        'the top bar keeps AeroTask\'s own glass (no second glass)');
    await openEach(out);

    await orlaMenu(out);
    await aeroTaskHud(out);
    await aeroTaskContract(settings);

    Main.overview.show();
    await waitFor(() => Main.overview.visible, 3000);
    await sleep(1200);
    audit('overview');
    await shoot(out, 's-overview');
    Main.overview.dash.showAppsButton.checked = true;
    await sleep(1200);
    audit('app grid');
    await shoot(out, 's-grid');
    Main.overview.hide();
    await waitFor(() => !Main.overview.visible, 3000);

    // Every order of turning them off and on: nothing left behind.
    const orders = [[UUID, ORLA, AEROTASK], [ORLA, AEROTASK, UUID], [AEROTASK, UUID, ORLA]];
    for (const order of orders) {
        for (const uuid of order) {
            manager.disableExtension(uuid);
            await sleep(500);
        }
        report(glassed().length === 0 && findAll(global.stage, a => hasGlass(a)).length === 0,
            `off in the order ${order.map(u => u.split('@')[0]).join(', ')}: no Aero Blur glass left`);
        for (const uuid of [...order].reverse()) {
            manager.enableExtension(uuid);
            await sleep(800);
        }
        report(await waitFor(() => [UUID, ORLA, AEROTASK].every(u => manager.lookup(u)?.state === 1), 6000),
            `on again after ${order.map(u => u.split('@')[0]).join(', ')}: all three running`);
        await sleep(1000);
        audit(`after ${order[0].split('@')[0]} first`);
    }
    await shoot(out, 's-after-cycles');
    void settings;
}
