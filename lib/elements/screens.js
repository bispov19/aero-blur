// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/elements/screens.js — full-screen parts of the Shell: the Overview
// background, app folders, the lock screen and the screenshot UI.

import St from 'gi://St';

import * as AppDisplay from 'resource:///org/gnome/shell/ui/appDisplay.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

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
    }
}

export class AppFoldersElement extends Element {
    static id = 'app-folders';

    enable() {
        this.hookAfter(AppDisplay.AppFolderDialog.prototype, 'popup', dialog => {
            if (dialog._viewBox)
                this.attach(dialog._viewBox);
        });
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
