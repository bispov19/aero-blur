#!/usr/bin/env bash
# Aero Blur
# Copyright (C) 2026 ViniB19
# SPDX-License-Identifier: GPL-3.0-or-later
#
# screenshots.sh — remakes every picture from the real extension: the top bar
# in a headless GNOME Shell (scripts/test-shell.sh) and the preferences window
# (scripts/test-prefs.sh). English pictures go to store/screenshots/ (for
# extensions.gnome.org), Portuguese ones to docs/screenshots/ (README).

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
WALLPAPER="file:///usr/share/backgrounds/gnome/map-d.svg"

shoot() {
    local lang="$1" out="$2"
    local shell_out prefs_log
    shell_out="$(mktemp -d)"
    AERO_TEST_LANG="$lang" AERO_TEST_WALLPAPER="$WALLPAPER" AERO_TEST_OUT="$shell_out" \
        ./scripts/test-shell.sh >/dev/null
    prefs_log="$(AERO_PREFS_LANG="$lang" ./scripts/test-prefs.sh)"
    local prefs_out
    prefs_out="$(sed -n 's/^Pictures: //p' <<< "$prefs_log")"
    mkdir -p "$out"
    cp "$shell_out/full.png" "$out/top-bar.png"
    cp "$shell_out/closeup.png" "$out/top-bar-closeup.png"
    cp "$prefs_out/dark-1.png" "$out/preferences.png"
    cp "$prefs_out/dark-2.png" "$out/elements.png"
    cp "$prefs_out/dark-3.png" "$out/about.png"
}

echo "==> English (store/screenshots)"
TMP_EN="$(mktemp -d)"
shoot en_US.UTF-8 "$TMP_EN"
mkdir -p store/screenshots
cp "$TMP_EN/top-bar.png" store/screenshots/01-top-bar-glass.png
cp "$TMP_EN/top-bar-closeup.png" store/screenshots/02-top-bar-closeup.png
cp "$TMP_EN/preferences.png" store/screenshots/03-preferences.png

echo "==> Portuguese (docs/screenshots)"
shoot pt_BR.UTF-8 docs/screenshots
echo "==> Done"
