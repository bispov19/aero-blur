// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/hooks.js — calls back after some GNOME Shell methods run, so the glass
// can be put on popups that the Shell creates or opens on demand.
//
// Each method is wrapped once, only while at least one element listens to
// it, and the original is put back when the last listener leaves. Several
// elements can share a hook without wrapping the method twice. Errors in a
// listener are logged and never reach the Shell.

const hooks = new Map();

/**
 * @param {object} proto - a prototype, e.g. PopupMenu.PopupMenu.prototype
 * @param {string} name - method name
 * @param {function(object, *, Array): void} listener - (instance, result, args)
 * @returns {function()} call it to stop listening
 */
export function after(proto, name, listener) {
    let hook = hooks.get(proto)?.get(name);
    if (!hook) {
        const original = proto[name];
        if (typeof original !== 'function')
            throw new Error(`Aero Blur: ${name} is not a method here`);
        hook = {original, listeners: new Set()};
        const listeners = hook.listeners;
        proto[name] = function (...args) {
            const result = original.apply(this, args);
            for (const callback of listeners) {
                try {
                    callback(this, result, args);
                } catch (e) {
                    console.error(`Aero Blur: error after ${name}:`, e);
                }
            }
            return result;
        };
        if (!hooks.has(proto))
            hooks.set(proto, new Map());
        hooks.get(proto).set(name, hook);
    }
    hook.listeners.add(listener);

    return () => {
        hook.listeners.delete(listener);
        if (hook.listeners.size === 0 && hooks.get(proto)?.get(name) === hook) {
            proto[name] = hook.original;
            hooks.get(proto).delete(name);
            if (hooks.get(proto).size === 0)
                hooks.delete(proto);
        }
    };
}

/** Puts every original method back (safety net for disable()). */
export function restoreAll() {
    for (const [proto, methods] of hooks) {
        for (const [name, hook] of methods)
            proto[name] = hook.original;
    }
    hooks.clear();
}
