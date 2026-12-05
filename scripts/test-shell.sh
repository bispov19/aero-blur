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
#   AERO_TEST_EXTRA_DIRS="/path/a /path/b" AERO_TEST_SCENARIO=compat ./scripts/test-shell.sh
#   AERO_TEST_SCALE=2 ./scripts/test-shell.sh                # interface scale 2
#   AERO_TEST_FRACTIONAL=1.333 ./scripts/test-shell.sh       # fractional interface scale
#   AERO_TEST_DCONF="dash-enabled=false panel-mode='dynamic'"   # start with these settings
#   AERO_TEST_DCONF_FILE=/some/dump.ini ./scripts/test-shell.sh  # also load a "dconf dump /" file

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
for dir in ${AERO_TEST_EXTRA_DIRS:-}; do
    uuid="$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['uuid'])" "$dir/metadata.json")"
    ln -s "$dir" "$EXT_DIR/$uuid"
    glib-compile-schemas "$dir/schemas" 2>/dev/null || true
    EXTRA_LIST="$EXTRA_LIST'$uuid', "
done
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
[ -n "${AERO_TEST_SCALE:-}" ] && dconf write /org/gnome/desktop/interface/scaling-factor "uint32 ${AERO_TEST_SCALE:-}"
[ -n "${AERO_TEST_DCONF_FILE:-}" ] && dconf load / < "${AERO_TEST_DCONF_FILE:-}"
for pair in ${AERO_TEST_DCONF:-}; do dconf write "/org/gnome/shell/extensions/aero-blur/\${pair%%=*}" "\${pair#*=}"; done
exec timeout 600 \${AERO_TEST_GDB:+gdb -batch -x $WORK/gdb.cmd --args} gnome-shell --headless --virtual-monitor ${AERO_TEST_MONITOR:-1920x1080} ${AERO_TEST_MONITOR2:+--virtual-monitor $AERO_TEST_MONITOR2} --wayland --no-x11
INNER
chmod +x "$WORK/session.sh"
if [ "${AERO_TEST_GDB:-}" = segv ]; then
    printf 'set pagination off\nset debuginfod enabled off\nhandle SIGPIPE nostop noprint\nrun\nbt 40\ncall (void)gjs_dumpstack()\nquit\n' > "$WORK/gdb.cmd"
else
    printf 'set pagination off\nset debuginfod enabled off\nset breakpoint pending on\nbreak pixman_region32_init_rect if (int)$ecx < 0 || (int)$r8d < 0\nrun\nbt 30\ncontinue\nbt 30\ncontinue\n' > "$WORK/gdb.cmd"
fi

echo "==> Starting a headless GNOME Shell ($WORK)"
env -u WAYLAND_DISPLAY -u DISPLAY \
    XDG_CONFIG_HOME="$WORK/config" XDG_DATA_HOME="$WORK/data" XDG_CACHE_HOME="$WORK/cache" \
    AERO_TEST_OUT="${AERO_TEST_OUT:-}" AERO_TEST_PERF="${AERO_TEST_PERF:-}" AERO_TEST_SCENARIO="${AERO_TEST_SCENARIO:-}" AERO_TEST_FRACTIONAL="${AERO_TEST_FRACTIONAL:-}" AERO_PERF_ANIMATED="${AERO_PERF_ANIMATED:-}" AERO_PERF_SECONDS="${AERO_PERF_SECONDS:-}" AERO_TEST_GDB="${AERO_TEST_GDB:-}" \
    AERO_TEST_WINDOW="$PROJECT_DIR/tests/shell/window.js" SHELL_DEBUG=backtrace-warnings \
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
