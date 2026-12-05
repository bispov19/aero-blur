// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// prefs/stylesPage.js — "Styles" page: pick where (popups, dock, bars,
// screens or everything), click a style and see it on a whole desktop
// preview before applying it, choose static or dynamic, apply.

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {LOOKS, TARGETS, applyLook, currentLook, lookStyle, recommendedMode} from '../lib/looks.js';
import {neutralize, readPresets, resolveOptions, resolveStyle} from '../lib/style.js';
import {DesktopPreview, GlassPreview} from './preview.js';

export function lookTexts() {
    return {
        standard: [_('Standard'), _('A moderate blur of what is behind, darkened, with a translucent veil on popups: the tone of Blur my Shell.')],
        liquid: [_('Liquid Glass'), _('Like the liquid glass of macOS: clear, no white veil, the edge bends what is behind like a lens and the light is a thin line on the rim.')],
        glass: [_('Glass'), _('Light frosted glass with a white veil and a bright border.')],
        simple: [_('Simple blur'), _('Just the blur, see-through: what is behind shows clearly, only slightly dimmed. No color, shadow or shine.')],
        acrylic: [_('Acrylic'), _('Strong blur, a gray tone and a visible grain.')],
        dark: [_('Dark frosted'), _('Dark, discreet frosted glass.')],
        mist: [_('Mist'), _('Very blurred, bright and milky.')],
    };
}

function targetTexts() {
    return {
        popups: _('Popups'),
        dock: _('Dock'),
        bars: _('Bars'),
        screens: _('Screens'),
        all: _('Everything'),
    };
}

// The element whose radius and corners a target's preview borrows.
const SAMPLE = {popups: 'quick-settings', dock: 'dash', bars: 'panel', screens: 'overview', all: 'quick-settings'};
const SHAPE = {popups: 'popup', dock: 'dock', bars: 'bar', screens: 'screen', all: 'popup'};

const scheme = () => (Adw.StyleManager.get_default().dark ? 'dark' : 'light');

function toggleGroup(items, onChange) {
    const box = new Gtk.Box({css_classes: ['linked'], halign: Gtk.Align.CENTER});
    const buttons = new Map();
    let first = null;
    for (const [value, label] of items) {
        const button = new Gtk.ToggleButton({label});
        if (first)
            button.group = first;
        else
            first = button;
        button.connect('toggled', () => {
            if (button.active)
                onChange(value);
        });
        buttons.set(value, button);
        box.append(button);
    }
    return {box, buttons};
}

/**
 * @param {object} params
 * @param {Adw.PreferencesWindow} params.window
 * @param {Gio.Settings} params.settings
 * @param {Array<function()>} params.cleanups
 * @returns {Adw.PreferencesPage}
 */
export function buildStylesPage({window, settings, cleanups}) {
    const page = new Adw.PreferencesPage({
        title: _('Styles'),
        icon_name: 'starred-symbolic',
    });
    const texts = lookTexts();
    const targets = targetTexts();
    const state = {target: 'popups', look: 'standard', mode: recommendedMode('popups')};
    // refresh() marks buttons active, which fires their handlers: ignore those.
    let updating = false;

    // --- The whole desktop preview.
    const top = new Adw.PreferencesGroup({
        title: _('Choose a style'),
        description: _('Pick where, click a style and see it on the preview below. Nothing changes until you apply it.'),
    });
    const desktop = new DesktopPreview({height: 300});
    const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 12});
    box.append(desktop);

    const where = toggleGroup(Object.keys(TARGETS).map(t => [t, targets[t]]), value => {
        if (updating)
            return;
        state.target = value;
        state.mode = recommendedMode(value);
        refresh();
    });
    const modes = toggleGroup([['static', _('Static (light)')], ['dynamic', _('Dynamic (real transparency)')]], value => {
        if (updating)
            return;
        state.mode = value;
        refresh();
    });
    const modeHint = new Gtk.Label({css_classes: ['dim-label', 'caption'], wrap: true,
        justify: Gtk.Justification.CENTER});
    box.append(where.box);
    box.append(modes.box);
    box.append(modeHint);
    top.add(box);
    page.add(top);

    // --- The style cards.
    const cardsGroup = new Adw.PreferencesGroup();
    const flow = new Gtk.FlowBox({
        selection_mode: Gtk.SelectionMode.NONE, column_spacing: 12, row_spacing: 12,
        min_children_per_line: 2, max_children_per_line: 3, homogeneous: true,
    });
    const cards = [];
    for (const look of LOOKS) {
        const [name, description] = texts[look.id];
        const preview = new GlassPreview({shape: 'popup', height: 96, can_target: false});
        const inner = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 4});
        inner.append(preview);
        inner.append(new Gtk.Label({label: name, css_classes: ['heading'], margin_top: 4}));
        inner.append(new Gtk.Label({label: description, css_classes: ['dim-label', 'caption'],
            wrap: true, justify: Gtk.Justification.CENTER, max_width_chars: 30}));
        const button = new Gtk.ToggleButton({child: inner, css_classes: ['aero-mode-card']});
        if (cards.length)
            button.group = cards[0].button;
        button.connect('toggled', () => {
            if (!button.active || updating)
                return;
            state.look = look.id;
            refresh();
        });
        cards.push({look, button, preview});
        flow.append(button);
    }
    cardsGroup.add(flow);

    const apply = new Gtk.Button({css_classes: ['suggested-action', 'pill'], halign: Gtk.Align.CENTER,
        margin_top: 12});
    apply.connect('clicked', () => {
        const look = LOOKS.find(l => l.id === state.look);
        const mode = state.target === 'screens' ? 'static' : state.mode;
        applyLook(settings, look, texts[look.id][0], state.target, mode);
        window.add_toast(new Adw.Toast({
            title: _('%s applied to %s').format(texts[look.id][0], targets[state.target].toLowerCase()),
            timeout: 3,
        }));
    });
    cardsGroup.add(apply);
    page.add(cardsGroup);

    // --- What each target uses now.
    const usage = new Adw.PreferencesGroup({title: _('In use now')});
    const usageRows = {};
    for (const target of ['popups', 'dock', 'bars', 'screens']) {
        const row = new Adw.ActionRow({title: targets[target]});
        usageRows[target] = row;
        usage.add(row);
    }
    page.add(usage);

    function lookName(id) {
        if (id === '')
            return _('Global values');
        if (id === 'mixed')
            return _('Mixed');
        if (texts[id])
            return texts[id][0];
        const preset = readPresets(settings).find(p => p.id === id);
        return preset?.name ?? _('Own preset');
    }

    function refresh() {
        updating = true;
        try {
            draw();
        } finally {
            updating = false;
        }
    }

    function draw() {
        const look = LOOKS.find(l => l.id === state.look);
        const chosen = lookStyle(look);
        const staticOnly = state.target === 'screens';
        const mode = staticOnly ? 'static' : state.mode;

        where.buttons.get(state.target).active = true;
        modes.buttons.get(mode).active = true;
        modes.box.sensitive = !staticOnly;
        modeHint.label = staticOnly
            ? _('Screens only have the static glass: behind them there is only the wallpaper.')
            : mode === 'dynamic'
                ? _('Dynamic: windows behind show through the glass. Uses more CPU and GPU while they move.')
                : _('Static: the blurred wallpaper, made once and cached. The lightest choice.');
        for (const card of cards) {
            card.button.active = card.look.id === state.look;
            card.preview.shape = SHAPE[state.target];
            card.preview.dark = scheme() === 'dark';
            const cardStyle = lookStyle(card.look);
            card.preview.update(state.target === 'screens' ? neutralize(cardStyle) : cardStyle, {
                ...resolveOptions(settings, SAMPLE[state.target]),
                mode: staticOnly ? 'static' : mode,
            });
        }
        apply.label = _('Apply %s to %s').format(texts[look.id][0], targets[state.target].toLowerCase());

        // The desktop: the selected target shows the chosen style, the
        // others what they use now.
        desktop.selected = state.target;
        desktop.dark = scheme() === 'dark';
        for (const target of ['bars', 'dock', 'popups', 'screens']) {
            const element = SAMPLE[target];
            const options = resolveOptions(settings, element);
            if (state.target === target || state.target === 'all') {
                const shown = target === 'screens' ? neutralize({...chosen}) : chosen;
                desktop.setPart(target, shown, {...options, mode: target === 'screens' ? 'static' : mode});
            }
            else
                desktop.setPart(target, resolveStyle(settings, element, scheme()), options);
        }

        for (const [target, row] of Object.entries(usageRows))
            row.subtitle = lookName(currentLook(settings, target));
    }

    // Start on the style the popups use, if it is one of the looks.
    const inUse = currentLook(settings, 'popups');
    if (LOOKS.some(l => l.id === inUse)) {
        state.look = inUse;
        state.mode = settings.get_string('quick-settings-mode') === 'static' ? 'static' : 'dynamic';
    }
    refresh();
    const handler = settings.connect('changed', refresh);
    cleanups.push(() => settings.disconnect(handler));
    return page;
}
