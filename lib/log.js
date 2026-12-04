// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/log.js — optional detailed messages (the "debug" setting). Off by
// default; when on, they go to the system log, readable with:
//   journalctl -f -o cat /usr/bin/gnome-shell | grep "Aero Blur"

let enabled = false;

export function setDebug(on) {
    enabled = Boolean(on);
}

export function debug(message) {
    if (enabled)
        console.log(`Aero Blur [debug]: ${message}`);
}
