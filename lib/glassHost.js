// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/glassHost.js — puts a GlassEffect on one Shell widget and takes it off
// again, leaving the widget exactly as it was.
//
// While attached:
//   - the widget's own theme background and shadow are made transparent
//     (inline style, the old one is kept and restored), so the glass shows;
//   - the widget itself stops drawing into an offscreen buffer (Clutter's
//     offscreen redirect): that buffer is sized to the widget and would cut
//     off the shadow around it;
//   - in dynamic mode its ancestors stop too, because the dynamic glass has
//     to read the screen directly. The old values are restored.

import {GlassEffect} from './render/glassEffect.js';

const TRANSPARENT = ' background-color: transparent; background-image: none;' +
    ' box-shadow: none; border-color: transparent;';
const EFFECT_NAME = 'aero-blur-glass';
// Put on a widget by another extension that draws its own glass there.
export const SKIP_CLASS = 'aero-blur-skip';

// Several dynamic glasses can share an ancestor: count who needs it direct.
const redirectHolds = new Map();

function holdRedirect(actor) {
    let hold = redirectHolds.get(actor);
    if (!hold) {
        hold = {value: actor.get_offscreen_redirect(), count: 0};
        redirectHolds.set(actor, hold);
        actor.set_offscreen_redirect(0);
    }
    hold.count++;
}

function releaseRedirect(actor) {
    const hold = redirectHolds.get(actor);
    if (!hold)
        return;
    hold.count--;
    if (hold.count > 0)
        return;
    redirectHolds.delete(actor);
    try {
        actor.set_offscreen_redirect(hold.value);
    } catch {
        // The actor is gone; nothing to restore.
    }
}

export class GlassAttachment {
    /**
     * @param {Clutter.Actor} target
     * @param {object} params
     * @param {BackdropRegistry} params.registry
     * @param {boolean} [params.replace] - draw only the glass (placeholders)
     * @param {boolean} [params.keepStyle] - do not touch the widget's style
     * @param {boolean} [params.classOnly] - make it see-through with the
     *   stylesheet class only (for widgets whose inline style the Shell
     *   rewrites, such as the top bar)
     */
    constructor(target, {registry, replace = false, keepStyle = false, classOnly = false}) {
        this.target = target;
        this._redirects = [];
        this._keepStyle = keepStyle || typeof target.get_style !== 'function';
        this._classOnly = classOnly;
        this._oldStyle = null;

        this.effect = new GlassEffect({registry, replace});
        target.add_effect_with_name(EFFECT_NAME, this.effect);
        holdRedirect(target);

        this._seeThrough = false;
        this._wantEnabled = true;
        // Another extension that draws its own glass on this widget says so
        // with the SKIP_CLASS style class (docs/COMPATIBILITY.md): the glass
        // pauses and the widget keeps its own look until the class is gone.
        this._skipWatch = {};
        this._skipped = this._hasSkipClass();
        if (typeof target.connectObject === 'function' && 'style_class' in target)
            target.connectObject('notify::style-class', () => this._syncSkip(), this._skipWatch);
        this.effect.enabled = !this._skipped;
        this._setSeeThrough(!this._skipped);
    }

    _hasSkipClass() {
        return Boolean(this.target.has_style_class_name?.(SKIP_CLASS));
    }

    _syncSkip() {
        const skipped = this._hasSkipClass();
        if (skipped === this._skipped)
            return;
        this._skipped = skipped;
        this.effect.enabled = this._wantEnabled && !skipped;
        this._setSeeThrough(!skipped && !this._keepThemeOption && !this._themeOverride);
    }

    /** Whether another extension asked for no glass here (SKIP_CLASS). */
    get skipped() {
        return this._skipped;
    }

    _applyTransparent() {
        this.target.set_style(`${this._oldStyle ?? ''}${TRANSPARENT}`);
    }

    /**
     * See-through: the widget's own theme background is hidden so the glass
     * shows. Off: the theme background is drawn over the glass (for themes
     * with translucent backgrounds, or a solid top bar).
     */
    _setSeeThrough(on) {
        if (this._keepStyle || this._seeThrough === on)
            return;
        this._seeThrough = on;
        const target = this.target;
        if (on) {
            if (!this._classOnly) {
                this._oldStyle = target.get_style();
                this._applyTransparent();
                // Docks and panels from other extensions rewrite their inline
                // style (e.g. their own transparency). Keep their latest style
                // to restore later, and stay see-through meanwhile.
                target.connectObject('notify::style', () => {
                    const style = target.get_style() ?? '';
                    if (style.endsWith(TRANSPARENT))
                        return;
                    this._oldStyle = style || null;
                    this._applyTransparent();
                }, this);
            }
            target.add_style_class_name('aero-blur-glass');
        } else {
            target.disconnectObject(this);
            if (!this._classOnly)
                target.set_style(this._oldStyle);
            target.remove_style_class_name('aero-blur-glass');
        }
    }

    /** Shows or hides the theme background (e.g. a solid top bar). */
    set themeBackground(show) {
        this._themeOverride = show;
        this._setSeeThrough(!show && !this._keepThemeOption && !this._skipped);
    }

    /**
     * @param {object} style - resolved style
     * @param {object} options - {mode, radius, image}
     */
    configure(style, options) {
        this.effect.configure(style, options);
        this._keepThemeOption = Boolean(options.keepTheme);
        this._setSeeThrough(!this._keepThemeOption && !this._themeOverride && !this._skipped);
        if (options.mode === 'dynamic')
            this._stopRedirects();
        else
            this._restoreRedirects();
    }

    set enabled(value) {
        this._wantEnabled = value;
        this.effect.enabled = value && !this._skipped;
    }

    _stopRedirects() {
        if (this._redirects.length)
            return;
        for (let actor = this.target.get_parent(); actor; actor = actor.get_parent()) {
            if (actor.get_offscreen_redirect() === 0 && !redirectHolds.has(actor))
                continue;
            holdRedirect(actor);
            this._redirects.push(actor);
        }
    }

    _restoreRedirects() {
        for (const actor of this._redirects)
            releaseRedirect(actor);
        this._redirects = [];
    }

    /**
     * @param {boolean} targetDestroyed - the widget is being destroyed
     */
    destroy(targetDestroyed = false) {
        if (!targetDestroyed)
            this.target.disconnectObject?.(this._skipWatch);
        this._restoreRedirects();
        releaseRedirect(this.target);
        this.effect.destroyGlass();
        if (!targetDestroyed)
            this._setSeeThrough(false);
        this.effect = null;
        this.target = null;
    }
}
