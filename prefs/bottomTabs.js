// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/bottomTabs.js — keeps the page tabs at the bottom of the window.
//
// Adw.PreferencesWindow only shows its bottom tab bar when the window is
// narrow; when it is wide the tabs go to the header bar. Here the bottom bar
// is always shown and the header bar shows the window title instead. If a
// future libadwaita changes these inner widgets, the tabs simply stay on top.

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

function findWidget(widget, test) {
    if (test(widget))
        return widget;
    for (let child = widget.get_first_child(); child; child = child.get_next_sibling()) {
        const found = findWidget(child, test);
        if (found)
            return found;
    }
    return null;
}

/**
 * @param {Adw.PreferencesWindow} window
 */
export function keepTabsAtBottom(window) {
    const bar = findWidget(window, w => w instanceof Adw.ViewSwitcherBar);
    const headerSwitcher = findWidget(window, w => w instanceof Adw.ViewSwitcher &&
        w.get_parent() instanceof Gtk.Stack);
    const titleStack = headerSwitcher?.get_parent();
    const title = titleStack ? findWidget(titleStack, w => w instanceof Adw.WindowTitle) : null;
    if (!bar || !title)
        return;

    const apply = () => {
        if (!bar.reveal)
            bar.reveal = true;
        if (titleStack.visible_child !== title)
            titleStack.visible_child = title;
    };
    // libadwaita moves the tabs back up whenever the window is resized.
    titleStack.connect('notify::visible-child', apply);
    bar.connect('notify::reveal', apply);
    apply();
}
