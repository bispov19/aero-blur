#!/usr/bin/env bash
# Aero Blur
# Copyright (C) 2026 ViniB19
# SPDX-License-Identifier: GPL-3.0-or-later
#
# test-siblings.sh — Aero Blur next to Orla Dock and AeroTask (the author's
# other extensions) in a headless GNOME Shell. Nothing is installed or
# changed outside the test Shell.
#
#   ./scripts/test-siblings.sh
#   AERO_TEST_OUT=/some/dir ./scripts/test-siblings.sh       # also save screenshots
#   AERO_TEST_DCONF_FILE=/some/dump.ini ./scripts/test-siblings.sh

set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
# The projects next to this one (../orla-dock, ../aerotask) when they are
# there, so changes to them are tested before they are installed; otherwise
# the copies installed for this user. AERO_SIBLINGS=installed forces those.
EXT_HOME="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions"
DIRS=""
EXTRA=""
for pair in orla-dock:orla-dock@viniciusbispo19 aerotask:aerotask@bispov19; do
    folder="${pair%%:*}"
    uuid="${pair#*:}"
    if [ "${AERO_SIBLINGS:-}" != installed ] && [ -f "../$folder/metadata.json" ]; then
        DIRS="$DIRS $(cd "../$folder" && pwd)"
    elif [ -d "$EXT_HOME/$uuid" ]; then
        EXTRA="$EXTRA $uuid"
    else
        echo "SKIP $uuid is not here"
    fi
done
AERO_TEST_EXTRA_DIRS="$DIRS" AERO_TEST_EXTRA="$EXTRA" AERO_TEST_SCENARIO=siblings exec ./scripts/test-shell.sh
