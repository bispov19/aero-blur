// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/elements/bars.js — the top bar, the dash (and docks such as Dash to
// Dock), the window list and Dash to Panel's bars.

import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Element, findByStyleClass} from './base.js';

/**
 * Watches Main.layoutManager.uiGroup for new chrome (docks and bars added by
 * other extensions) and calls back once per frame at most.
 */
class ChromeWatcher {
    constructor(callback) {
        this._callback = callback;
        this._laterId = 0;
        this._gone = false;
        Main.layoutManager.uiGroup.connectObject(
            'child-added', () => this._schedule(),
            'child-removed', () => this._schedule(),
            // At Shell shutdown the stage goes away before extensions do.
            'destroy', () => {
                this._gone = true;
                this._cancel();
            },
            this);
    }

    _schedule() {
        if (this._laterId || this._gone)
            return;
        this._laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._laterId = 0;
            this._callback();
            return false;
        });
    }

    _cancel() {
        if (this._laterId)
            global.compositor.get_laters().remove(this._laterId);
        this._laterId = 0;
    }

    destroy() {
        this._cancel();
        if (!this._gone)
            Main.layoutManager.uiGroup.disconnectObject(this);
    }
}

export class PanelElement extends Element {
    static id = 'panel';

    enable() {
        this._scan();
        Main.overview.connectObject(
            'showing', () => this._sync(),
            'hidden', () => this._sync(),
            this);
        Main.sessionMode.connectObject('updated', () => this._sync(), this);
        // Dash to Panel builds one bar per monitor (each with a "panel"
        // widget). They are found when they appear.
        this._watcher = new ChromeWatcher(() => this._scan());
    }

    // Dash to Panel moves the top bar into its own bars (one per monitor,
    // style class "dashtopanelPanel"); then those get the glass instead, so
    // there is never glass twice.
    _dashToPanelBars() {
        const bars = [];
        for (const child of Main.layoutManager.uiGroup.get_children())
            bars.push(...findByStyleClass(child, 'dashtopanelPanel'));
        return bars;
    }

    _scan() {
        const bars = this._dashToPanelBars();
        if (bars.length) {
            this.detach(Main.panel);
            for (const bar of bars)
                this.attach(bar);
        } else {
            // The Overview rewrites the top bar's inline style while it opens
            // and closes, so its see-through look comes from the stylesheet.
            this.attach(Main.panel, {classOnly: true});
        }
        this._sync();
    }

    // In the Overview and on the lock screen GNOME's top bar is see-through
    // over GNOME's own background, so its glass steps aside there.
    _sync() {
        const inOverview = Main.overview.visible;
        const locked = Main.sessionMode.isLocked;
        for (const attachment of this.attachments) {
            const isTopBar = attachment.target === Main.panel;
            attachment.enabled = !locked && !(isTopBar && inOverview);
        }
    }

    disable() {
        this._watcher?.destroy();
        this._watcher = null;
        Main.overview.disconnectObject(this);
        Main.sessionMode.disconnectObject(this);
        super.disable();
    }
}

export class DashElement extends Element {
    static id = 'dash';

    enable() {
        this._scan();
        this._watcher = new ChromeWatcher(() => this._scan());
    }

    _scan() {
        const backgrounds = [Main.overview.dash?._background];
        // Docks from other extensions (Dash to Dock and similar) use the same
        // "dash-background" style class for their background.
        for (const child of Main.layoutManager.uiGroup.get_children()) {
            if (child !== Main.layoutManager.overviewGroup)
                backgrounds.push(...findByStyleClass(child, 'dash-background'));
        }
        for (const target of backgrounds)
            this.attach(target);
    }

    disable() {
        this._watcher?.destroy();
        this._watcher = null;
        super.disable();
    }
}

export class WindowListElement extends Element {
    static id = 'window-list';

    enable() {
        this._scan();
        this._watcher = new ChromeWatcher(() => this._scan());
    }

    // The "Window List" extension of GNOME adds a "bottom-panel" bar.
    _scan() {
        for (const child of Main.layoutManager.uiGroup.get_children()) {
            if (child.has_style_class_name?.('bottom-panel'))
                this.attach(child);
        }
    }

    disable() {
        this._watcher?.destroy();
        this._watcher = null;
        super.disable();
    }
}
