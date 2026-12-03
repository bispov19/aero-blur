#!/usr/bin/env bash
# Aero Blur
# Copyright (C) 2026 ViniB19
# SPDX-License-Identifier: GPL-3.0-or-later
#
# test-shell.sh — starts a headless GNOME Shell with the packed Aero Blur and
# the test runner (tests/shell/aero-blur-test@local), which checks the
# extension from the inside. It uses its own temporary settings, so yours are
# not touched. Any JavaScript error or warning from Aero Blur files fails.
#
#   ./scripts/test-shell.sh                 # one 1920x1080 monitor
#   AERO_TEST_MONITOR2=1280x1024 ./scripts/test-shell.sh   # two monitors
#   AERO_TEST_OUT=/some/dir ./scripts/test-shell.sh        # also save screenshots
#   AERO_TEST_EXTRA="uuid1 uuid2" ./scripts/test-shell.sh   # with your other extensions

set -uo pipefail
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UUID="aero-blur@bispov19"
WALLPAPER="${AERO_TEST_WALLPAPER:-file:///usr/share/backgrounds/gnome/blobs-d.svg}"

"$PROJECT_DIR/scripts/pack.sh" >/dev/null || exit 1

WORK="$(mktemp -d -t aero-blur-test-XXXXXX)"
EXT_DIR="$WORK/data/gnome-shell/extensions"
mkdir -p "$WORK/config" "$EXT_DIR/$UUID"
unzip -q "$PROJECT_DIR/dist/$UUID.shell-extension.zip" -d "$EXT_DIR/$UUID"
glib-compile-schemas "$EXT_DIR/$UUID/schemas"
ln -s "$PROJECT_DIR/tests/shell/aero-blur-test@local" "$EXT_DIR/aero-blur-test@local"
EXTRA_LIST=""
for x in ${AERO_TEST_EXTRA:-}; do
    ln -s "$(readlink -f "${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$x")" "$EXT_DIR/$x"
    EXTRA_LIST="$EXTRA_LIST'$x', "
done

cat > "$WORK/session.sh" <<INNER
dconf write /org/gnome/shell/enabled-extensions "[$EXTRA_LIST'$UUID', 'aero-blur-test@local']"
dconf write /org/gnome/shell/disable-user-extensions false
dconf write /org/gnome/shell/welcome-dialog-last-shown-version "'999'"
dconf write /org/gnome/desktop/background/picture-uri "'$WALLPAPER'"
dconf write /org/gnome/desktop/background/picture-uri-dark "'$WALLPAPER'"
dconf write /org/gnome/desktop/interface/color-scheme "'prefer-dark'"
exec timeout 300 gnome-shell --headless --virtual-monitor ${AERO_TEST_MONITOR:-1920x1080} ${AERO_TEST_MONITOR2:+--virtual-monitor $AERO_TEST_MONITOR2} --wayland --no-x11
INNER
chmod +x "$WORK/session.sh"

echo "==> Starting a headless GNOME Shell ($WORK)"
env -u WAYLAND_DISPLAY -u DISPLAY \
    XDG_CONFIG_HOME="$WORK/config" XDG_DATA_HOME="$WORK/data" XDG_CACHE_HOME="$WORK/cache" \
    AERO_TEST_OUT="${AERO_TEST_OUT:-}" SHELL_DEBUG=backtrace-warnings \
    ${AERO_TEST_LANG:+LANG=$AERO_TEST_LANG LANGUAGE=${AERO_TEST_LANG%%.*}} \
    dbus-run-session -- "$WORK/session.sh" > "$WORK/shell.log" 2>&1

grep -o 'AEROTEST \(PASS\|FAIL\|INFO\).*' "$WORK/shell.log" | sed 's/^AEROTEST //'
FAILS=$(grep -c 'AEROTEST FAIL' "$WORK/shell.log")
if ! grep -q 'AEROTEST DONE' "$WORK/shell.log"; then
    echo "FAIL the tests did not finish"
    FAILS=$((FAILS + 1))
fi
OWN=$(grep -cE "extensions/$UUID/|Aero Blur:" "$WORK/shell.log")
if [ "$OWN" -gt 0 ]; then
    echo "FAIL $OWN log line(s) from Aero Blur:"
    grep -B2 -A4 -E "extensions/$UUID/|Aero Blur:" "$WORK/shell.log" | head -40
    FAILS=$((FAILS + 1))
fi

echo "Log: $WORK/shell.log"
if [ "$FAILS" -gt 0 ]; then
    echo "==> $FAILS failure(s)"
    exit 1
fi
echo "==> All passed"
