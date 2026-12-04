// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// tests/shell/window.js — a colorful app window for the headless tests, so
// the dynamic glass has something sharp to blur and Alt+Tab has a window.
// Started by the test runner extension; not part of the package.

import Gtk from 'gi://Gtk?version=4.0';
import System from 'system';

// --animate: repaint a moving gradient every frame (worst case for glass
// over it, used by the performance scenes).
const animate = System.programArgs.includes('--animate');
// --white: a plain white window (the hardest background for white text).
const white = System.programArgs.includes('--white');

const css = new Gtk.CssProvider();
css.load_from_string(`
window { background: linear-gradient(135deg, #ff5f6d 0%, #ffc371 35%, #47cf73 65%, #2f80ed 100%); }
label { font-size: 64px; font-weight: 800; color: white; }
`);

const app = new Gtk.Application({
    application_id: white ? 'org.example.AeroBlurTestWhite' : 'org.example.AeroBlurTestWindow',
});
app.connect('activate', () => {
    Gtk.StyleContext.add_provider_for_display(
        imports.gi.Gdk.Display.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
    const window = new Gtk.ApplicationWindow({application: app, title: 'Aero Blur test', default_width: 1400, default_height: 860});
    if (white) {
        const area = new Gtk.DrawingArea();
        area.set_draw_func((_area, cr, width, height) => {
            cr.setSourceRGB(1, 1, 1);
            cr.rectangle(0, 0, width, height);
            cr.fill();
        });
        window.set_child(area);
        window.set_title('Aero Blur white');
        window.maximize();
    } else if (animate) {
        const area = new Gtk.DrawingArea();
        area.set_draw_func((_area, cr, width, height) => {
            const t = (Date.now() % 4000) / 4000;
            for (let x = 0; x < width; x += 40) {
                const hue = (x / width + t) % 1;
                cr.setSourceRGB(0.5 + 0.5 * Math.sin(6.283 * hue), 0.5 + 0.5 * Math.sin(6.283 * (hue + 0.33)),
                    0.5 + 0.5 * Math.sin(6.283 * (hue + 0.66)));
                cr.rectangle(x, 0, 40, height);
                cr.fill();
            }
        });
        area.add_tick_callback(() => {
            area.queue_draw();
            return true;
        });
        window.set_child(area);
        window.maximize();
    } else {
        const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, valign: Gtk.Align.CENTER, spacing: 24});
        for (const text of ['Aero Blur', 'GNOME Shell 51', 'Static · Dynamic · Liquid'])
            box.append(new Gtk.Label({label: text}));
        window.set_child(box);
    }
    window.present();
});
app.run([]);
