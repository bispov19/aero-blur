# Aero Blur

**Author:** ViniB19

Frosted glass for GNOME Shell: static and light by default, dynamic and liquid when you want.

## Description

Aero Blur puts frosted glass on GNOME Shell's own surfaces: the top bar, the dash and docks such as Dash to Dock, Dash to Panel's bars, GNOME's window list, quick settings, the calendar, top bar menus and other Shell menus, notification banners, on-screen displays, the Alt+Tab and workspace switchers, dialogs, the Overview background, app folders, the lock screen and the screenshot tool. App windows and the menus inside apps are never blurred.

By default the glass is static: each monitor's wallpaper is blurred once and kept in a cache, and every element draws its own piece of it. Nothing is blurred again until the wallpaper, a monitor, the scale or a setting changes, and nothing is redrawn while nothing changes. A closed popup costs nothing.

Any element can switch to the dynamic mode, which blurs whatever is behind it (windows included). It only works when the Shell repaints that element, so a still screen costs nothing; it uses more CPU and GPU while things behind it move, and the preferences say so.

Both modes cut rounded corners with a soft edge, so they never leak or look jagged, and each element has its own radius. The glass can combine blur, brightness, a tint color, noise, pixelation, a thin light border, a soft shadow and an optional liquid glass effect (refraction at the edges and a specular rim). Styles can be global, saved as presets that you create, duplicate and delete, or set per element, and a picture can replace the wallpaper behind any popup. A button restores every default.

Preferences in English and Brazilian Portuguese.

## Tested on

GNOME Shell 51 (Fedora, Wayland), with one and two monitors, with Dash to Dock 111 and Dash to Panel 74, and with Blur my Shell disabled.

## License

GPL-3.0-or-later — Copyright (C) 2026 ViniB19 — https://github.com/bispov19/aero-blur
