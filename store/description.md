# Aero Blur

**Author:** ViniB19

Frosted glass for GNOME Shell: static and light by default, dynamic and liquid when you want.

## Description

Pick a ready-made style for the popups, the dock, the bars, the screens or everything, after seeing it on a desktop preview: Standard (the default: a moderate blur, darkened, with a translucent veil on popups, in the tone of Blur my Shell), Liquid Glass (in the manner of macOS: clear, no white veil, a lens-like edge and a thin line of light on the rim), Glass (light frosted), Simple blur (just the blur, see-through), Acrylic, Dark frosted or Mist. Each style is complete, down to a reading veil on popups that thickens by itself over bright windows, so text stays readable over any window behind it.

Aero Blur puts frosted glass on GNOME Shell's own surfaces: the top bar, the dash and docks such as Dash to Dock, Dash to Panel's bars, GNOME's window list, the on-screen keyboard, quick settings and their submenus, the calendar and its notification cards, top bar menus and other Shell menus, notification banners, on-screen displays, the Alt+Tab and workspace switchers, dialogs and the dimmed screen behind them, input method candidates, the window resize hint, the Overview background, app folders (the open folder blurs the grid behind it, and folder tiles become rounded glass), the lock screen and the screenshot tool. App windows and the menus inside apps are never blurred.

By default the glass is static: each monitor's wallpaper is blurred once and kept in a cache, and every element draws its own piece of it. Nothing is blurred again until the wallpaper, a monitor, the scale or a setting changes, and nothing is redrawn while nothing changes. A closed popup costs nothing.

Any element can switch to the dynamic mode, which blurs whatever is behind it (windows included). It only works when the Shell repaints that element, so a still screen costs nothing, and it keeps its blur while nothing behind it changes; it uses more CPU and GPU while things behind it move, and the preferences say so. In power saver mode it pauses by itself.

Both modes cut rounded corners with a soft edge, so they never leak or look jagged, and each element has its own radius and choice of corners. The glass combines blur, brightness, contrast, saturation, a tint color with blend modes, noise and pixelation in the order you choose, a thin light border, a soft shadow, a fade, and an optional liquid glass effect with refraction, rim light, specular highlight and edge glow. A guard keeps the Shell's text readable over bright or dark wallpapers, and the top bar can turn solid when a window touches it.

Styles can be global, presets (start from six ready-made looks, then create, duplicate and delete your own, with one preset for the light and one for the dark system style) or set per element, and a picture can replace the wallpaper behind any popup. The preferences show live previews of the glass, and every setting can be saved to and loaded from a file. A button restores every default.

Preferences in English and Brazilian Portuguese.

It also works with Dash to Dock, Dash to Panel, Hide Top Bar and Coverflow Alt-Tab (whose wallpaper background becomes glass), and side by side with Orla Dock and AeroTask. Other extensions can give any popup of theirs Aero Blur's glass with the aero-blur-surface style class, or ask for none with aero-blur-skip.

## Tested on

GNOME Shell 51 (Fedora, Wayland), with one and two monitors and scale 2, with Dash to Dock 111, Dash to Panel 74, Hide Top Bar 129 and Coverflow Alt-Tab 92, and with Blur my Shell disabled.

## License

GPL-3.0-or-later — Copyright (C) 2026 ViniB19 — https://github.com/bispov19/aero-blur
