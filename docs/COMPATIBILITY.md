<!--
Aero Blur
Copyright (C) 2026 ViniB19
SPDX-License-Identifier: GPL-3.0-or-later
-->

# Aero Blur next to other extensions

Contract version 2. Version 2 adds the `aero-blur-surface` class, which gives any popup of another
extension Aero Blur's glass; it is described (in Portuguese) in [INTEGRATION.md](../INTEGRATION.md).
This page covers version 1, which still applies.

Aero Blur puts its glass on GNOME Shell surfaces. An extension that draws
its own glass or background on one of them can ask Aero Blur to step back, so a surface never
gets two glasses.

## Asking for no glass

Add the style class `aero-blur-skip` to the widget:

```js
Main.panel.add_style_class_name('aero-blur-skip');      // Aero Blur leaves the top bar
menu.box.add_style_class_name('aero-blur-skip');        // ...or one menu
```

While the class is there, Aero Blur pauses its glass on that widget and gives it back its own
background and inline style. As soon as the class is removed, the glass comes back. The class is
watched (`notify::style-class`), so it can change at any time, in any order, before or after
Aero Blur is turned on. Without Aero Blur the class does nothing.

The class is read on the widget that gets the glass: the top bar (`Main.panel`), a menu's box
(`menu.box`, the `.popup-menu-content`), a dock's background, and so on.

## What Aero Blur says (read only)

```js
const aero = Main.extensionManager.lookup('aero-blur@bispov19')?.stateObj?.coexist;
aero?.version      // 2 (see INTEGRATION.md for what 2 adds)
aero?.skipClass    // 'aero-blur-skip'
aero?.glassClass   // 'aero-blur-glass': on every widget that shows Aero Blur's glass now
```

A widget with `aero-blur-glass` shows Aero Blur's glass under it. An extension should not paint
its own background over it (that would cover the glass) nor rewrite its `border-radius`.

## The author's other extensions

| Surface | Glass |
| --- | --- |
| Orla Dock: the dock, its folder stacks, its start menu, its taskbar | Orla Dock's own; with "Follow Aero Blur" (its default) it uses this extension's Dock (`dash`) style, live |
| Orla Dock: app and file menus (right click), labels, window previews | Orla Dock's own (`aero-blur-skip`); with "Follow Aero Blur" it uses Aero Blur's "Other menus" style, live |
| AeroTask: top bar in its Transparent, Black and Glass styles | AeroTask's (it adds `aero-blur-skip`) |
| AeroTask: top bar in the GNOME style | Aero Blur's (top bar element) |
| AeroTask: menus with the Farol look | AeroTask's (it adds `aero-blur-skip`) |
| AeroTask: plain menus, clock panel, control center | Aero Blur's (it keeps their style out of the way) |

`scripts/test-siblings.sh` checks all of this in a headless GNOME Shell with the three
extensions, including turning them off and on in several orders.

### Orla Dock follows Aero Blur's material

Orla Dock draws the glass of its own dock and popups (the dock's glass keeps a fixed size while its
icons magnify, so nothing is redrawn per frame) and marks them `aero-blur-skip`: one glass per actor.
Its material can follow Aero Blur: it reads Aero Blur's settings (the `dash` element for the dock,
`menus` for its popups), the ready-made looks with the same values, and the presets saved here, and
updates live when Aero Blur is turned on, off, reloaded or changed. Its Liquid Glass uses a faithful
port of this extension's glass shader. Details: `docs/AERO-BLUR.md` in Orla Dock.
