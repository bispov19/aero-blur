// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/surfaces.js — glass for other extensions' popups (INTEGRATION.md).
//
// A widget with the style class "aero-blur-surface" gets Aero Blur's glass,
// with the style, mode, radius and on/off switch of one of Aero Blur's
// popup elements: the one named by an "aero-blur-kind-<element>" class
// ("aero-blur-kind-osd" for a volume or brightness display), or "menus".
// So the surface follows every Aero Blur setting live, like the Shell's own
// popups, and Aero Blur stays the only place where the glass is drawn.
//
// Surfaces are found when they enter Main.uiGroup (directly or inside
// something added there, as Main.layoutManager.addChrome and addTopChrome
// do) or the modal dialog group, when Aero Blur starts, and when another
// extension hands one over with coexist.surface(actor). Adding or removing
// the class later is followed on widgets Aero Blur already knows.

import Meta from 'gi://Meta';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {ELEMENTS} from './style.js';

export const SURFACE_CLASS = 'aero-blur-surface';
export const KIND_PREFIX = 'aero-blur-kind-';
export const RADIUS_THEME_CLASS = 'aero-blur-radius-theme';
export const DEFAULT_KIND = 'menus';

/** The Aero Blur elements a surface can take its look from. */
export const SURFACE_KINDS = Object.freeze(ELEMENTS.filter(e => e.group === 'popups').map(e => e.id));

const EFFECT_NAME = 'aero-blur-glass';

function classesOf(actor) {
    return (actor.get_style_class_name?.() ?? '').split(/\s+/).filter(Boolean);
}

function kindOf(actor) {
    const named = classesOf(actor).find(c => c.startsWith(KIND_PREFIX))?.slice(KIND_PREFIX.length);
    return SURFACE_KINDS.includes(named) ? named : DEFAULT_KIND;
}

function findSurfaces(root, found = []) {
    if (root.has_style_class_name?.(SURFACE_CLASS))
        found.push(root);
    for (const child of root.get_children())
        findSurfaces(child, found);
    return found;
}

export class SurfaceWatcher {
    /**
     * @param {function(string): ?Element} elementFor - the running element
     *   with this id, or null when it is switched off
     */
    constructor(elementFor) {
        this._elementFor = elementFor;
        // actor → {kind, element (the one that put the glass on it, if any)}
        this._surfaces = new Map();
        this._pending = new Set();
        this._pendingOwner = {};
        this._laterId = 0;
    }

    enable() {
        const groups = [Main.layoutManager.uiGroup, Main.layoutManager.modalDialogGroup].filter(Boolean);
        for (const group of groups) {
            group.connectObject('child-added', (_group, child) => this._queue(child), this);
            this.scan(group);
        }
    }

    /** Looks for surfaces in a widget and everything inside it. */
    scan(root) {
        for (const actor of findSurfaces(root))
            this.add(actor);
    }

    // A new widget is often filled right after it is added: look at it just
    // before the next frame, once.
    _queue(actor) {
        if (this._pending.has(actor))
            return;
        this._pending.add(actor);
        // Gone before it was looked at: drop it.
        actor.connectObject('destroy', () => this._pending.delete(actor), this._pendingOwner);
        if (this._laterId)
            return;
        this._laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._laterId = 0;
            const pending = [...this._pending];
            this._pending.clear();
            for (const actor of pending) {
                actor.disconnectObject(this._pendingOwner);
                this.scan(actor);
            }
            return false;
        });
    }

    /**
     * Follows a widget that has (or may get) the surface class. Safe to call
     * more than once.
     *
     * @param {Clutter.Actor} actor
     */
    add(actor) {
        if (!(actor instanceof St.Widget) || this._surfaces.has(actor))
            return;
        const entry = {kind: null, element: null};
        this._surfaces.set(actor, entry);
        actor.connectObject(
            'destroy', () => this._forget(actor, true),
            'notify::style-class', () => this._update(actor),
            'style-changed', () => this._syncRadius(actor),
            this);
        this._update(actor);
    }

    _update(actor) {
        const entry = this._surfaces.get(actor);
        if (!entry)
            return;
        if (!actor.has_style_class_name(SURFACE_CLASS)) {
            this._release(actor, entry);
            entry.kind = null;
            return;
        }
        const kind = kindOf(actor);
        if (kind !== entry.kind) {
            this._release(actor, entry);
            entry.kind = kind;
        }
        this._attach(actor, entry);
    }

    _attach(actor, entry) {
        if (entry.element)
            return;
        const element = this._elementFor(entry.kind);
        if (!element)
            return; // switched off: attached when it is switched on (sync)
        // Glass put there by one of Aero Blur's own elements already.
        if (actor.get_effect(EFFECT_NAME))
            return;
        element.attach(actor, {optionsOverride: this._radiusOverride(actor)});
        entry.element = element;
    }

    _release(actor, entry) {
        if (entry.element) {
            try {
                entry.element.detach(actor);
            } catch {
                // The element is already gone.
            }
        }
        entry.element = null;
    }

    // The surface's own corner radius (CSS border-radius) when it asks for it
    // with RADIUS_THEME_CLASS; otherwise the element's radius setting.
    _radiusOverride(actor) {
        if (!actor.has_style_class_name(RADIUS_THEME_CLASS))
            return null;
        const node = actor.peek_theme_node?.();
        if (!node)
            return null;
        const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
        return {radius: node.get_border_radius(St.Corner.TOPLEFT) / Math.max(1, scaleFactor)};
    }

    _syncRadius(actor) {
        const entry = this._surfaces.get(actor);
        if (!entry?.element || !actor.has_style_class_name(RADIUS_THEME_CLASS))
            return;
        const attachment = entry.element.attachmentOf?.(actor);
        const override = this._radiusOverride(actor);
        if (!attachment || !override || attachment.optionsOverride?.radius === override.radius)
            return;
        attachment.optionsOverride = override;
        entry.element.updateStyle();
    }

    /** An element was switched on: give it the surfaces of its kind. */
    sync(kind) {
        for (const [actor, entry] of this._surfaces) {
            if (entry.kind === kind && !entry.element)
                this._attach(actor, entry);
        }
    }

    /** An element was switched off (it already took its glass away). */
    dropped(kind) {
        for (const entry of this._surfaces.values()) {
            if (entry.kind === kind)
                entry.element = null;
        }
    }

    _forget(actor, destroyed) {
        const entry = this._surfaces.get(actor);
        if (!entry)
            return;
        this._surfaces.delete(actor);
        if (!destroyed) {
            actor.disconnectObject(this);
            this._release(actor, entry);
        }
    }

    /** How many surfaces are followed (read by the tests). */
    get size() {
        return this._surfaces.size;
    }

    disable() {
        if (this._laterId) {
            global.compositor.get_laters().remove(this._laterId);
            this._laterId = 0;
        }
        for (const actor of this._pending)
            actor.disconnectObject(this._pendingOwner);
        this._pending.clear();
        Main.layoutManager.uiGroup.disconnectObject(this);
        Main.layoutManager.modalDialogGroup?.disconnectObject(this);
        for (const actor of [...this._surfaces.keys()])
            this._forget(actor, false);
    }
}
