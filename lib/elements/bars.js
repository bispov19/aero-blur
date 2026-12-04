// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/elements/bars.js — the top bar (and Dash to Panel's bars), the dash
// (and docks such as Dash to Dock), the window list and the on-screen
// keyboard.

import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Element, findByStyleClass} from './base.js';

/**
 * Watches Main.layoutManager.uiGroup for new chrome (docks and bars added by
 * other extensions) and calls back once per frame at most.
 */
export class ChromeWatcher {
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

/**
 * Follows the windows of the active workspace and tells, for a rectangle
 * (a bar), whether a window touches it or comes within a few pixels.
 * Signals only; checks are coalesced into one per frame.
 */
class WindowProximity {
    constructor(callback) {
        this._callback = callback;
        this._laterId = 0;
        const schedule = () => this._schedule();
        global.display.connectObject(
            'window-created', (_display, window) => this._watch(window),
            'restacked', schedule,
            this);
        global.workspace_manager.connectObject('active-workspace-changed', schedule, this);
        Main.overview.connectObject('hidden', schedule, this);
        for (const actor of global.get_window_actors())
            this._watch(actor.get_meta_window());
    }

    _watch(window) {
        if (!window)
            return;
        const schedule = () => this._schedule();
        window.connectObject(
            'position-changed', schedule,
            'size-changed', schedule,
            'notify::minimized', schedule,
            'unmanaged', () => {
                window.disconnectObject(this);
                schedule();
            },
            this);
        schedule();
    }

    _schedule() {
        if (this._laterId)
            return;
        this._laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._laterId = 0;
            this._callback();
            return false;
        });
    }

    /**
     * @param {{x: number, y: number, width: number, height: number}} rect
     * @returns {boolean}
     */
    isNear(rect, gap = 5) {
        const workspace = global.workspace_manager.get_active_workspace();
        return workspace.list_windows().some(window => {
            if (window.minimized || !window.showing_on_its_workspace?.() ||
                window.get_window_type() === Meta.WindowType.DESKTOP || window.skip_taskbar)
                return false;
            const frame = window.get_frame_rect();
            return frame.x < rect.x + rect.width + gap && frame.x + frame.width > rect.x - gap &&
                frame.y < rect.y + rect.height + gap && frame.y + frame.height > rect.y - gap;
        });
    }

    destroy() {
        if (this._laterId)
            global.compositor.get_laters().remove(this._laterId);
        this._laterId = 0;
        global.display.disconnectObject(this);
        global.workspace_manager.disconnectObject(this);
        Main.overview.disconnectObject(this);
        for (const actor of global.get_window_actors())
            actor.get_meta_window()?.disconnectObject(this);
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
        this._syncProximity();
    }

    ownsKey(key) {
        return key === 'panel-proximity' || key === 'panel-in-overview';
    }

    onOwnSetting(key) {
        if (key === 'panel-proximity')
            this._syncProximity();
        this._sync();
    }

    _syncProximity() {
        const mode = this.context.settings.get_string('panel-proximity');
        if (mode === 'off') {
            this._proximity?.destroy();
            this._proximity = null;
        } else if (!this._proximity) {
            this._proximity = new WindowProximity(() => this._sync());
        }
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

    _windowNear(target) {
        if (!this._proximity)
            return false;
        const extents = target.get_transformed_extents();
        return this._proximity.isNear({
            x: extents.get_x(), y: extents.get_y(),
            width: extents.get_width(), height: extents.get_height(),
        });
    }

    // In the Overview GNOME's top bar is see-through over GNOME's own
    // background, so by default its glass steps aside there. On the lock
    // screen it always does. With "proximity", a window touching the bar
    // makes it solid (theme background) or is the only time it gets glass.
    _sync() {
        const inOverview = Main.overview.visible;
        const locked = Main.sessionMode.isLocked;
        const keepInOverview = this.context.settings.get_boolean('panel-in-overview');
        const mode = this.context.settings.get_string('panel-proximity');
        for (const attachment of this.attachments) {
            const isTopBar = attachment.target === Main.panel;
            const hidden = locked || (isTopBar && inOverview && !keepInOverview);
            const near = !hidden && !inOverview && mode !== 'off' && this._windowNear(attachment.target);
            let glass = !hidden;
            let solid = false;
            if (mode === 'solid' && near) {
                glass = false;
                solid = true;
            } else if (mode === 'glass' && !near && !inOverview) {
                glass = false;
            }
            attachment.enabled = glass;
            attachment.themeBackground = solid;
        }
    }

    disable() {
        this._proximity?.destroy();
        this._proximity = null;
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

export class KeyboardElement extends Element {
    static id = 'keyboard';

    // GNOME's on-screen keyboard is created when it is first needed, inside
    // Main.layoutManager.keyboardBox.
    enable() {
        const box = Main.layoutManager.keyboardBox;
        box.connectObject('child-added', (_box, child) => this._take(child), this);
        for (const child of box.get_children())
            this._take(child);
    }

    _take(child) {
        if (child.name === 'keyboard')
            this.attach(child);
    }

    disable() {
        Main.layoutManager.keyboardBox.disconnectObject(this);
        super.disable();
    }
}
