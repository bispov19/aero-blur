// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/render/damage.js — knows when what is behind the glass may have
// changed, so the dynamic glass can keep its blur otherwise.
//
// A single counter ("generation") moves on whenever something that can sit
// behind a popup or a bar changes: a window draws a new frame, moves,
// resizes, opens or closes; the workspace switches; the Overview opens or
// closes; the wallpaper or the monitors change. Each dynamic glass remembers
// the generation of its blur; if it is unchanged (and only the glass itself
// is being redrawn), the blur is reused. Only signals are used, no timers.

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class DamageTracker {
    constructor() {
        this.generation = 0;
        this._bump = () => this.generation++;
        // At Shell shutdown the window group goes away before disable().
        this._gone = false;
        global.window_group.connectObject(
            'child-added', (_group, actor) => {
                this._watch(actor);
                this._bump();
            },
            'child-removed', this._bump,
            'destroy', () => {
                this._gone = true;
            },
            this);
        for (const actor of global.get_window_actors())
            this._watch(actor);

        global.workspace_manager.connectObject('active-workspace-changed', this._bump, this);
        Main.overview.connectObject('showing', this._bump, 'hidden', this._bump, this);
        Main.layoutManager.connectObject('monitors-changed', this._bump, this);
    }

    _watch(actor) {
        if (typeof actor.get_meta_window !== 'function')
            return;
        actor.connectObject(
            'damaged', this._bump,
            'notify::allocation', this._bump,
            'notify::visible', this._bump,
            this);
    }

    destroy() {
        if (!this._gone) {
            global.window_group.disconnectObject(this);
            for (const actor of global.get_window_actors())
                actor.disconnectObject(this);
        }
        global.workspace_manager.disconnectObject(this);
        Main.overview.disconnectObject(this);
        Main.layoutManager.disconnectObject(this);
    }
}
