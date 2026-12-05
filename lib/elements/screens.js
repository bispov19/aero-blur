// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/elements/screens.js — full-screen parts of the Shell: the Overview
// background, app folders, the lock screen and the screenshot UI.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as AppDisplay from 'resource:///org/gnome/shell/ui/appDisplay.js';
import * as Layout from 'resource:///org/gnome/shell/ui/layout.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Workspace from 'resource:///org/gnome/shell/ui/workspace.js';

import {ChromeWatcher} from './bars.js';
import {Element} from './base.js';

// The Shell's own workspace corner radius (BACKGROUND_CORNER_RADIUS_PIXELS).
const THEME_WORKSPACE_RADIUS = 30;

export class OverviewElement extends Element {
    static id = 'overview';

    // One see-through placeholder per monitor at the bottom of the Overview,
    // drawn as glass (static only: behind the Overview there is nothing else
    // to blur but the wallpaper).
    enable() {
        this._placeholders = [];
        this._followed = new Set();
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

    // The Shell rounds a workspace in the wallpaper's own pixels, so a small
    // workspace (in the app grid, at the top) ends up almost square. Here
    // the radius is divided by how much the workspace is shrunk, so every
    // workspace shows the same rounded corners at any size, and it follows
    // the size while it changes.
    _roundWorkspace(background) {
        const setting = this.context.settings.get_int('overview-workspace-radius');
        const content = background._bgManager?.backgroundActor?.content;
        if (!content)
            return;
        if (!this._followed.has(background)) {
            this._followed.add(background);
            background.connectObject('notify::allocation', () => this._roundWorkspace(background),
                'destroy', () => this._followed.delete(background), this);
        }
        const radius = setting < 0 ? THEME_WORKSPACE_RADIUS : setting;
        const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
        // (The allocation, not "width": a widget outside the stage has no
        // theme to measure itself with.)
        const monitor = Main.layoutManager.monitors[background._monitorIndex];
        const width = background.has_allocation() ? background.get_allocation_box().get_width() : 0;
        const ratio = monitor?.width > 0 && width > 0 ? Math.min(1, width / monitor.width) : 1;
        const state = background._stateAdjustment?.value ?? 1;
        const progress = Math.max(state, Math.min(1, (1 - ratio) * 4));
        content.rounded_clip_radius = radius * scaleFactor * progress / Math.max(0.05, ratio);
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
        for (const background of this._followed)
            background.disconnectObject(this);
        this._followed.clear();
        super.disable();
        this._roundAll();
    }
}

// The shade an open folder draws over the grid: lighter while the grid
// behind is blurred (the blur already sets the folder apart), and the
// Shell's own when it is not.
const FOLDER_SHADE = {normal: 0.3, highlight: 0.12};
const SHELL_SHADE = new Cogl.Color({red: 0, green: 0, blue: 0, alpha: 204});
const FOLDER_ANIMATION_TIME = 200;
// The theme's corner radius of a folder tile in the app grid.
const TILE_RADIUS = 16;

export class AppFoldersElement extends Element {
    static id = 'app-folders';

    // Three parts, all with rounded corners: the open folder (glass that
    // blurs the grid behind it), the grid behind an open folder (a
    // see-through placeholder under the folder's shade, as large as the
    // screen) and the folder tiles in the grid.
    enable() {
        this._behind = new Map();
        this.hookAfter(AppDisplay.AppFolderDialog.prototype, 'popup', dialog => this._onPopup(dialog));
        this.hookAfter(AppDisplay.AppFolderDialog.prototype, '_zoomAndFadeIn',
            dialog => this._shade(dialog, FOLDER_SHADE.normal));
        this.hookAfter(AppDisplay.AppFolderDialog.prototype, '_setLighterBackground',
            (dialog, _result, [lighter]) => this._shade(dialog, lighter ? FOLDER_SHADE.highlight : FOLDER_SHADE.normal));
        this.hookAfter(AppDisplay.AppDisplay.prototype, '_redisplay', view => this._syncTiles(view));
        this._syncTiles(this._appDisplay());
    }

    ownsKey(key) {
        return key === 'app-folders-behind' || key === 'app-folders-tiles';
    }

    onOwnSetting(key) {
        if (key === 'app-folders-tiles') {
            this._syncTiles(this._appDisplay());
            return;
        }
        if (!this._behindOn()) {
            for (const dialog of [...this._behind.keys()])
                this._dropBehind(dialog);
        }
    }

    _appDisplay() {
        return Main.overview._overview?.controls?._appDisplay ?? null;
    }

    _behindOn() {
        return this.context.settings.get_boolean('app-folders-behind');
    }

    _onPopup(dialog) {
        if (dialog._viewBox)
            this.attach(dialog._viewBox);
        if (this._behindOn())
            this._ensureBehind(dialog);
    }

    // The grid behind the folder: a placeholder right below the folder (so
    // the folder's shade is drawn over the blur), on the same monitor and
    // shown with it. It fades in and out with the shade.
    _ensureBehind(dialog) {
        if (this._behind.has(dialog) || !dialog.get_parent())
            return;
        const placeholder = new St.Widget({name: 'aero-blur-folder-backdrop', reactive: false});
        // The same place as the folder: the whole primary monitor.
        placeholder.add_constraint(new Layout.MonitorConstraint({primary: true}));
        dialog.get_parent().insert_child_below(placeholder, dialog);
        dialog.bind_property('visible', placeholder, 'visible', GObject.BindingFlags.SYNC_CREATE);
        const follow = () => {
            const alpha = dialog.background_color?.alpha ?? 0;
            placeholder.opacity = Math.round(255 * Math.min(1, alpha / (255 * FOLDER_SHADE.normal)));
        };
        dialog.connectObject('notify::background-color', follow, 'destroy', () => this._dropBehind(dialog), this);
        follow();
        this._behind.set(dialog, placeholder);
        this.attach(placeholder, {
            replace: true,
            keepStyle: true,
            styleOverride: {shadow: false},
            optionsOverride: {mode: 'dynamic', radius: 0, image: '', veilOn: false},
        });
    }

    _dropBehind(dialog) {
        const placeholder = this._behind.get(dialog);
        if (!placeholder)
            return;
        this._behind.delete(dialog);
        dialog.disconnectObject(this);
        this.detach(placeholder);
        placeholder.destroy();
        // Give an open folder the Shell's shade back.
        if (dialog._isOpen)
            dialog.background_color = SHELL_SHADE;
    }

    // Replaces the shade the Shell is easing to with a lighter one, over the
    // same time, while the grid behind is blurred.
    _shade(dialog, alpha) {
        if (!this._behind.has(dialog))
            return;
        dialog.ease({
            background_color: new Cogl.Color({red: 0, green: 0, blue: 0, alpha: Math.round(255 * alpha)}),
            duration: FOLDER_ANIMATION_TIME,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    // Folder tiles in the grid: rounded glass instead of the theme's opaque
    // gray (light, cached wallpaper glass: they sit on the Overview).
    _syncTiles(view) {
        const on = this.context.settings.get_boolean('app-folders-tiles');
        const tiles = new Set(on ? view?._folderIcons ?? [] : []);
        for (const attachment of [...this.attachments]) {
            const target = attachment.target;
            if (target instanceof AppDisplay.FolderIcon && !tiles.has(target))
                this.detach(target);
        }
        for (const tile of tiles) {
            this.attach(tile, {
                classOnly: true,
                styleOverride: {shadow: false},
                optionsOverride: {mode: 'static', radius: TILE_RADIUS, corners: [1, 1, 1, 1], image: ''},
            });
        }
    }

    disable() {
        for (const dialog of [...this._behind.keys()])
            this._dropBehind(dialog);
        this._behind = null;
        super.disable();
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
