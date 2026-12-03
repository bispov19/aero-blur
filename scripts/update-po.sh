#!/usr/bin/env bash
# Aero Blur
# Copyright (C) 2026 ViniB19
# SPDX-License-Identifier: GPL-3.0-or-later
#
# update-po.sh — extracts the translatable strings into po/aero-blur.pot and
# merges them into every po/*.po.

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

xgettext --from-code=UTF-8 --language=JavaScript --keyword=_ --keyword=N_ \
    --package-name="Aero Blur" --copyright-holder="ViniB19" \
    --output=po/aero-blur.pot \
    extension.js prefs.js lib/*.js lib/components/*.js prefs/*.js

for po in po/*.po; do
    [ -e "$po" ] || continue
    msgmerge --quiet --update --backup=none "$po" po/aero-blur.pot
done
echo "Updated po/aero-blur.pot"
