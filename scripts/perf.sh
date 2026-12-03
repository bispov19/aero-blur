#!/usr/bin/env bash
# Aero Blur
# Copyright (C) 2026 ViniB19
# SPDX-License-Identifier: GPL-3.0-or-later
#
# perf.sh — measures GNOME Shell's CPU and GPU use with each Aero Blur
# feature on and off, in a headless GNOME Shell on this machine's GPU
# (tests/shell/aero-blur-test@local/perf.js). Two scenes: a still screen and
# a window that repaints every frame behind quick settings.
#
#   ./scripts/perf.sh
#   AERO_PERF_SECONDS=10 ./scripts/perf.sh

set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

for animated in 0 1; do
    AERO_TEST_PERF=1 AERO_PERF_ANIMATED=$animated AERO_PERF_SECONDS="${AERO_PERF_SECONDS:-6}" \
        ./scripts/test-shell.sh | grep -E "^(INFO|FAIL)|==>" | grep -v "Starting"
    log="$(ls -td /tmp/aero-blur-test-*/ | head -1)shell.log"
    grep -o 'AEROTEST PERF.*' "$log" | sed 's/^AEROTEST PERF /  /'
done
