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
import * as Log from '../log.js';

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
        // Another element (or another extension's surface, INTEGRATION.md)
        // already gave it glass: one glass per widget.
        if (target.get_effect?.('aero-blur-glass'))
            return null;
        const {styleOverride, optionsOverride, ...hostParams} = params;
        const attachment = new GlassAttachment(target, {registry: this.context.registry, ...hostParams});
        // Fixed values for this one target (e.g. the dimmed screen behind a
        // dialog is always dynamic, square and without a shadow).
        attachment.styleOverride = styleOverride ?? null;
        attachment.optionsOverride = optionsOverride ?? null;
        this._attachments.set(target, attachment);
        target.connectObject('destroy', () => this._forget(target), this);
        this._configure(attachment, this.style(), this.options());
        Log.debug(`${this.id}: glass on ${target.constructor.name} ${target.style_class ?? target.name ?? ''}`);
        return attachment;
    }

    _configure(attachment, style, options) {
        attachment.configure(
            attachment.styleOverride ? {...style, ...attachment.styleOverride} : style,
            attachment.optionsOverride ? {...options, ...attachment.optionsOverride} : options);
    }

    /** Whether a setting key belongs to this element only (see onOwnSetting). */
    ownsKey(_key) {
        return false;
    }

    onOwnSetting(_key) {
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

    /** @returns {?GlassAttachment} the glass this element put on a widget */
    attachmentOf(target) {
        return this._attachments.get(target) ?? null;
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
            this._configure(attachment, style, options);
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
