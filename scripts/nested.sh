#!/usr/bin/env bash
# Aero Blur
# Copyright (C) 2026 ViniB19
# SPDX-License-Identifier: GPL-3.0-or-later
#
# nested.sh — opens a test GNOME Shell session inside a window, so a change
# can be tried without logging out. Needs the mutter-devkit package.

set -euo pipefail
export SHELL_DEBUG="${SHELL_DEBUG:-backtrace-warnings}"
exec dbus-run-session -- gnome-shell --devkit --wayland "$@"
