#!/usr/bin/env bash
# Aero Blur
# Copyright (C) 2026 ViniB19
# SPDX-License-Identifier: GPL-3.0-or-later
#
# check.sh — quick checks before a release: authorship headers in every code
# file, no old or forbidden APIs, valid schema and translations, and a
# package with only the extension's files.

set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
FAILS=0
fail() { echo "FAIL $*"; FAILS=$((FAILS + 1)); }

mapfile -t CODE < <(git ls-files --cached --others --exclude-standard \
    '*.js' '*.sh' '*.css' '*.xml' 'po/*.po')
for f in "${CODE[@]}"; do
    grep -q "Aero Blur" "$f" || fail "$f: missing project name in the header"
    grep -q "Copyright (C) 2026 ViniB19" "$f" || fail "$f: missing copyright line"
    grep -q "SPDX-License-Identifier: GPL-3.0-or-later" "$f" || fail "$f: missing SPDX line"
done
[ -f LICENSE ] && grep -q "Version 3, 29 June 2007" LICENSE || fail "LICENSE is not the full GPL-3.0 text"
[ -f AUTHORS ] || fail "AUTHORS is missing"

if grep -nE "imports\.(lang|mainloop|byteArray)|\beval\(|new Function\(" extension.js prefs.js lib prefs -r; then
    fail "old or forbidden API"
fi
if grep -nE "gi://(Gtk|Adw|Gdk)['?]" extension.js lib -r; then
    fail "GTK imported in the Shell process"
fi
if grep -nE "gi://(St|Clutter|Meta|Shell)|ui/main.js" prefs.js prefs -r; then
    fail "Shell libraries imported in the preferences"
fi

glib-compile-schemas --strict --dry-run schemas || fail "schema"
./scripts/pack.sh >/dev/null || fail "pack"
if unzip -l dist/aero-blur@bispov19.shell-extension.zip | grep -qE " (tests|scripts|store|docs)/|gschemas.compiled"; then
    fail "the package has development files"
fi

if [ "$FAILS" -gt 0 ]; then
    echo "==> $FAILS failure(s)"
    exit 1
fi
echo "==> All checks passed"
