#!/usr/bin/env bash
# Aero Blur
# Copyright (C) 2026 ViniB19
# SPDX-License-Identifier: GPL-3.0-or-later
#
# pack.sh — builds dist/aero-blur@bispov19.shell-extension.zip with only the
# files the extension needs (no tests, scripts or store images).

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

glib-compile-schemas --strict --dry-run schemas
for po in po/*.po; do
    msgfmt --check -o /dev/null "$po"
done

mkdir -p dist
gnome-extensions pack --force \
    --podir=po \
    --extra-source=lib \
    --extra-source=prefs \
    --extra-source=icons \
    --extra-source=prefs.css \
    --extra-source=LICENSE \
    --extra-source=AUTHORS \
    --out-dir=dist .
echo "dist/aero-blur@bispov19.shell-extension.zip"
