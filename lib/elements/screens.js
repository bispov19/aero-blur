// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/elements/screens.js — full-screen parts of the Shell: the Overview
// background, app folders, the lock screen and the screenshot UI.

import St from 'gi://St';

import * as AppDisplay from 'resource:///org/gnome/shell/ui/appDisplay.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Workspace from 'resource:///org/gnome/shell/ui/workspace.js';

import {ChromeWatcher} from './bars.js';
import {Element} from './base.js';

export class OverviewElement extends Element {
    static id = 'overview';

    // One see-through placeholder per monitor at the bottom of the Overview,
    // drawn as glass (static only: behind the Overview there is nothing else
    // to blur but the wallpaper).
    enable() {
        this._placeholders = [];
        this._build();
        Main.layoutManager.connectObject('monitors-changed', () => this._build(), this);
        // Workspace previews: a corner radius of our own instead of the
        // theme's, applied whenever the Shell updates it.
        this.hookAfter(Workspace.WorkspaceBackground.prototype, '_updateBorderRadius',
            background => this._roundWorkspace(background));
        this._roundAll();
    }

    ownsKey(key) {
        return key === 'overview-workspace-radius';
    }

    onOwnSetting() {
        this._roundAll();
    }

    _roundWorkspace(background) {
        const radius = this.context.settings.get_int('overview-workspace-radius');
        const content = background._bgManager?.backgroundActor?.content;
        if (radius < 0 || !content)
            return;
        const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
        const progress = background._stateAdjustment?.value ?? 1;
        content.rounded_clip_radius = radius * scaleFactor * progress;
    }

    // Asks every workspace preview to update its radius (the Shell's own
    // method runs first, so "-1" gives the theme's radius back).
    _roundAll() {
        const find = (actor, found) => {
            if (actor instanceof Workspace.WorkspaceBackground)
                found.push(actor);
            for (const child of actor.get_children())
                find(child, found);
            return found;
        };
        for (const background of find(Main.layoutManager.overviewGroup, []))
            background._updateBorderRadius();
    }

    _build() {
        this._clear();
        const group = Main.layoutManager.overviewGroup;
        for (const monitor of Main.layoutManager.monitors) {
            const placeholder = new St.Widget({
                name: 'aero-blur-overview',
                reactive: false,
                x: monitor.x,
                y: monitor.y,
                width: monitor.width,
                height: monitor.height,
            });
            group.insert_child_at_index(placeholder, 0);
            this._placeholders.push(placeholder);
            this.attach(placeholder, {replace: true, keepStyle: true});
        }
    }

    _clear() {
        for (const placeholder of this._placeholders) {
            this.detach(placeholder);
            placeholder.destroy();
        }
        this._placeholders = [];
    }

    disable() {
        Main.layoutManager.disconnectObject(this);
        this._clear();
        super.disable();
        this._roundAll();
    }
}

export class AppFoldersElement extends Element {
    static id = 'app-folders';

    enable() {
        this.hookAfter(AppDisplay.AppFolderDialog.prototype, 'popup', dialog => {
            if (dialog._viewBox)
                this.attach(dialog._viewBox);
            // The app grid behind an open folder: dynamic glass under the
            // dimming that the folder already draws.
            if (this.context.settings.get_boolean('app-folders-behind') && dialog.child)
                this.attach(dialog.child, {
                    keepStyle: true,
                    styleOverride: {shadow: false},
                    optionsOverride: {mode: 'dynamic', radius: 0, image: ''},
                });
        });
    }

    ownsKey(key) {
        return key === 'app-folders-behind';
    }

    onOwnSetting() {
        if (this.context.settings.get_boolean('app-folders-behind'))
            return;
        for (const attachment of this.attachments) {
            if (attachment.target.has_style_class_name?.('app-folder-dialog-container'))
                this.detach(attachment.target);
        }
    }
}

export class LockscreenElement extends Element {
    static id = 'lockscreen';

    // The lock screen already shows a blurred wallpaper (a Shell.BlurEffect
    // named "blur" on each monitor's background). While this element is on,
    // that blur is paused and Aero Blur's glass is drawn instead, so the lock
    // screen follows the same style. Everything is put back when it is off.
    enable() {
        this._pausedBlurs = new Map();
        Main.screenShield?.connectObject(
            'active-changed', () => this._scan(),
            'lock-screen-shown', () => this._scan(),
            this);
        this._scan();
    }

    _scan() {
        const group = Main.screenShield?._dialog?._backgroundGroup;
        if (!group)
            return;
        if (this._group !== group) {
            this._group?.disconnectObject(this);
            this._group = group;
            group.connectObject('child-added', () => this._scan(), this);
        }
        for (const background of group.get_children()) {
            const blur = background.get_effect('blur');
            if (blur && !this._pausedBlurs.has(background)) {
                this._pausedBlurs.set(background, blur.enabled);
                blur.enabled = false;
            }
            this.attach(background, {replace: true, keepStyle: true});
        }
    }

    detach(target) {
        super.detach(target);
        this._resumeBlur(target);
    }

    _forget(target) {
        super._forget(target);
        this._pausedBlurs.delete(target);
    }

    _resumeBlur(target) {
        if (!this._pausedBlurs.has(target))
            return;
        const blur = target.get_effect('blur');
        if (blur)
            blur.enabled = this._pausedBlurs.get(target);
        this._pausedBlurs.delete(target);
    }

    disable() {
        Main.screenShield?.disconnectObject(this);
        this._group?.disconnectObject(this);
        this._group = null;
        super.disable();
        for (const target of [...this._pausedBlurs.keys()])
            this._resumeBlur(target);
    }
}

export class ScreenshotElement extends Element {
    static id = 'screenshot';

    enable() {
        const panel = Main.screenshotUI?._panel;
        if (panel)
            this.attach(panel);
    }
}

export class CoverflowElement extends Element {
    static id = 'coverflow';

    // The Coverflow Alt-Tab extension shows a copy of the wallpaper behind
    // its window previews (a "coverflow-alt-tab-background-group" in the
    // Shell's UI group). While it is up, each wallpaper copy is drawn as
    // Aero Blur's static glass instead; its own dimming stays on top.
    enable() {
        this._groups = new Set();
        this._scan();
        this._watcher = new ChromeWatcher(() => this._scan());
    }

    _scan() {
        for (const child of Main.layoutManager.uiGroup.get_children()) {
            if (child.name !== 'coverflow-alt-tab-background-group' || this._groups.has(child))
                continue;
            this._groups.add(child);
            child.connectObject(
                'child-added', (_group, actor) => this._take(actor),
                'destroy', () => this._groups.delete(child),
                this);
            for (const actor of child.get_children())
                this._take(actor);
        }
    }

    _take(actor) {
        // Only the wallpaper copies (not the dimming actor).
        if (actor.constructor.name.includes('BackgroundActor'))
            this.attach(actor, {replace: true, keepStyle: true});
    }

    disable() {
        this._watcher?.destroy();
        this._watcher = null;
        for (const group of this._groups)
            group.disconnectObject(this);
        this._groups.clear();
        super.disable();
    }
}
