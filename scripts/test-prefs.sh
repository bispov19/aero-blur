#!/usr/bin/env bash
# Aero Blur
# Copyright (C) 2026 ViniB19
# SPDX-License-Identifier: GPL-3.0-or-later
#
# test-prefs.sh — opens the real preferences window in light and dark mode,
# checks the controls and saves a picture of every page. Settings live in
# memory only (GSETTINGS_BACKEND=memory), so yours are not touched. Any
# JavaScript error or warning from Aero Blur files fails.
#
#   ./scripts/test-prefs.sh                    # Portuguese
#   AERO_PREFS_LANG=en_US.UTF-8 ./scripts/test-prefs.sh

set -uo pipefail
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UUID="aero-blur@bispov19"
LANG_CODE="${AERO_PREFS_LANG:-pt_BR.UTF-8}"

"$PROJECT_DIR/scripts/pack.sh" >/dev/null || exit 1

WORK="$(mktemp -d -t aero-blur-prefs-XXXXXX)"
EXT="$WORK/gnome-shell/extensions/$UUID"
mkdir -p "$EXT" "$WORK/out"
unzip -q "$PROJECT_DIR/dist/$UUID.shell-extension.zip" -d "$EXT"
glib-compile-schemas "$EXT/schemas"

FAILS=0
for scheme in light dark; do
    GI_TYPELIB_PATH=/usr/lib64/gnome-shell/girepository-1.0:/usr/lib64/gnome-shell \
    LD_LIBRARY_PATH=/usr/lib64/gnome-shell \
    GSETTINGS_BACKEND=memory LANG="$LANG_CODE" LANGUAGE="${LANG_CODE%%.*}" \
    AERO_PREFS_EXPAND="${AERO_PREFS_EXPAND:-}" AERO_PREFS_HEIGHT="${AERO_PREFS_HEIGHT:-}" \
        timeout 120 gjs -m "$PROJECT_DIR/tests/prefs/render.js" "$EXT" "$WORK/out" "$scheme" \
        > "$WORK/$scheme.log" 2>&1 || FAILS=$((FAILS + 1))
    grep -E '^(PASS|FAIL)' "$WORK/$scheme.log"
    if grep -qE "JS ERROR|JS WARNING|Gjs-CRITICAL|extensions/$UUID/" "$WORK/$scheme.log"; then
        echo "FAIL error or warning from Aero Blur ($scheme):"
        grep -B2 -A6 -E "JS ERROR|JS WARNING|Gjs-CRITICAL|extensions/$UUID/" "$WORK/$scheme.log" | head -30
        FAILS=$((FAILS + 1))
    fi
done

echo "Pictures: $WORK/out/"
if [ "$FAILS" -gt 0 ]; then
    echo "==> $FAILS failure(s)"
    exit 1
fi
echo "==> All passed"
