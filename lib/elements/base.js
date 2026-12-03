// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/elements/base.js — what every element (top bar, quick settings, dash…)
// has in common: it attaches glass to some Shell widgets, restyles them when
// settings change, and removes everything in disable().
//
// An element that is switched off is never constructed, so it adds no
// effects, signals or hooks.

import {GlassAttachment} from '../glassHost.js';
import * as Hooks from '../hooks.js';

export class Element {
    /**
     * @param {object} context
     * @param {Gio.Settings} context.settings
     * @param {BackdropRegistry} context.registry
     * @param {function(string): object} context.styleFor
     * @param {function(string): object} context.optionsFor
     */
    constructor(context) {
        this.context = context;
        this._attachments = new Map();
        this._unhooks = [];
    }

    /** @returns {string} */
    get id() {
        return this.constructor.id;
    }

    enable() {
    }

    disable() {
        for (const unhook of this._unhooks)
            unhook();
        this._unhooks = [];
        for (const target of [...this._attachments.keys()])
            this.detach(target);
    }

    /** Listens after a Shell method; undone in disable(). */
    hookAfter(proto, name, listener) {
        this._unhooks.push(Hooks.after(proto, name, listener));
    }

    /**
     * Puts glass on a widget (once). It is removed by detach(), by disable()
     * or when the widget is destroyed.
     *
     * @param {Clutter.Actor} target
     * @param {object} [params] - see GlassAttachment
     * @returns {?GlassAttachment}
     */
    attach(target, params = {}) {
        if (!target || this._attachments.has(target))
            return this._attachments.get(target) ?? null;
        const attachment = new GlassAttachment(target, {registry: this.context.registry, ...params});
        this._attachments.set(target, attachment);
        target.connectObject('destroy', () => this._forget(target), this);
        attachment.configure(this.style(), this.options());
        return attachment;
    }

    detach(target) {
        const attachment = this._attachments.get(target);
        if (!attachment)
            return;
        this._attachments.delete(target);
        target.disconnectObject(this);
        attachment.destroy(false);
    }

    _forget(target) {
        const attachment = this._attachments.get(target);
        this._attachments.delete(target);
        attachment?.destroy(true);
    }

    get attachments() {
        return [...this._attachments.values()];
    }

    style() {
        return this.context.styleFor(this.id);
    }

    options() {
        return this.context.optionsFor(this.id);
    }

    updateStyle() {
        const style = this.style();
        const options = this.options();
        for (const attachment of this._attachments.values())
            attachment.configure(style, options);
    }
}

/** Depth-first search for descendants with a style class. */
export function findByStyleClass(root, styleClass, found = []) {
    if (root.has_style_class_name?.(styleClass))
        found.push(root);
    for (const child of root.get_children())
        findByStyleClass(child, styleClass, found);
    return found;
}
