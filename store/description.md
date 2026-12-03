# Aero Blur

**Author:** ViniB19

Light, static frosted glass for the GNOME Shell top bar.

## Description

Aero Blur puts a frosted glass behind the GNOME Shell top bar: the wallpaper under the bar is blurred, darkened or brightened, tinted and given a fine grain.

The blur is static. The wallpaper is blurred once and the result is kept in a cache; it is only blurred again when the wallpaper, a monitor, the display scale or one of the settings changes. There are no timers and nothing is redrawn every frame, so windows moving behind the bar cost nothing extra.

Settings: blur intensity, brightness, noise, tint color, tint strength and glass opacity. They are global values, and the top bar can also have a style of its own. A button restores every default.

The glass follows the primary monitor (multiple monitors and fractional scaling are supported), hides together with the top bar in fullscreen and fades out in the Overview. App windows and the menus inside apps are never blurred. Turning the extension off removes every effect it added.

Preferences in English and Brazilian Portuguese.

## Tested on

GNOME Shell 51 (Fedora, Wayland).

## License

GPL-3.0-or-later — Copyright (C) 2026 ViniB19 — https://github.com/bispov19/aero-blur
