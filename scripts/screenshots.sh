#!/usr/bin/env bash
# Aero Blur
# Copyright (C) 2026 ViniB19
# SPDX-License-Identifier: GPL-3.0-or-later
#
# screenshots.sh — remakes every picture from the real extension: the Shell
# scenes in a headless GNOME Shell (scripts/test-shell.sh, with a test window
# behind the popups) and the preferences window (scripts/test-prefs.sh).
# English pictures go to store/screenshots/ (extensions.gnome.org),
# Portuguese ones to docs/screenshots/ (README).

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

shoot() {
    local lang="$1" out="$2"
    AERO_TEST_LANG="$lang" AERO_TEST_OUT="$out" ./scripts/test-shell.sh >/dev/null
    local prefs
    prefs="$(AERO_PREFS_LANG="$lang" AERO_PREFS_EXPAND=1 AERO_PREFS_HEIGHT=900 ./scripts/test-prefs.sh | sed -n 's/^Pictures: //p')"
    cp "$prefs/dark-1.png" "$out/styles.png"
    cp "$prefs/dark-2.png" "$out/preferences.png"
    cp "$prefs/dark-3.png" "$out/elements.png"
    cp "$prefs/dark-4.png" "$out/presets.png"
    cp "$prefs/dark-5.png" "$out/behavior.png"
    cp "$prefs/dark-6.png" "$out/about.png"
}

echo "==> English (store/screenshots)"
EN="$(mktemp -d)"
shoot en_US.UTF-8 "$EN"
mkdir -p store/screenshots
rm -f store/screenshots/*.png
cp "$EN/look-liquid-desktop.png" store/screenshots/01-liquid-glass.png
cp "$EN/styles.png" store/screenshots/02-styles.png
cp "$EN/overview.png" store/screenshots/03-overview.png

echo "==> Portuguese (docs/screenshots)"
PT="$(mktemp -d)"
shoot pt_BR.UTF-8 "$PT"
mkdir -p docs/screenshots
rm -f docs/screenshots/*.png
for name in desktop overview quick-settings-static quick-settings-dynamic quick-settings-liquid \
    quick-settings-pixelate calendar notification osd switcher dialog app-folder lockscreen \
    window-list look-liquid look-glass look-simple styles preferences elements presets behavior about; do
    [ -f "$PT/$name.png" ] && cp "$PT/$name.png" "docs/screenshots/$name.png"
done
echo "==> Done"
