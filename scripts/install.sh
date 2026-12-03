#!/usr/bin/env bash
# Aero Blur
# Copyright (C) 2026 ViniB19
# SPDX-License-Identifier: GPL-3.0-or-later
#
# install.sh — packs the extension and installs it for the current user.
# On Wayland, GNOME Shell only sees a newly installed extension after you
# log out and back in; updates of an already loaded one also need that.

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

UUID="aero-blur@bispov19"

./scripts/pack.sh
gnome-extensions install --force "dist/$UUID.shell-extension.zip"
echo "Installed to ${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"

if gnome-extensions info "$UUID" >/dev/null 2>&1; then
    gnome-extensions enable "$UUID" && echo "Enabled $UUID"
else
    echo "GNOME Shell has not loaded $UUID yet: log out and back in, then run:"
    echo "  gnome-extensions enable $UUID"
fi
