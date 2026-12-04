// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/elements/popups.js — Shell popups: quick settings (and their
// submenus), the calendar (and its notification cards), top bar menus, other
// Shell menus, notification banners, on-screen displays, switchers, dialogs
// (and the dimmed screen behind them), input method candidates and the
// window resize hint.
//
// The glass is put on a popup the first time it opens and stays until the
// popup is destroyed or the element is switched off. A closed popup is not
// painted, so its glass costs nothing.

import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as IBusManager from 'resource:///org/gnome/shell/misc/ibusManager.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as OsdWindow from 'resource:///org/gnome/shell/ui/osdWindow.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as SwitcherPopup from 'resource:///org/gnome/shell/ui/switcherPopup.js';
import * as WindowManager from 'resource:///org/gnome/shell/ui/windowManager.js';
import * as WorkspaceSwitcherPopup from 'resource:///org/gnome/shell/ui/workspaceSwitcherPopup.js';

import {Element, findByStyleClass} from './base.js';

// The glass behind a popup's own glass (the screen behind a dialog, a card
// inside a popup) has no shadow and is square unless said otherwise.
const FLAT = {shadow: false};

/** Which element a Shell popup menu belongs to. */
export function menuKind(menu) {
    const {statusArea} = Main.panel;
    if (menu === statusArea.quickSettings?.menu)
        return 'quick-settings';
    if (menu === statusArea.dateMenu?.menu)
        return 'calendar';
    if (menu.sourceActor && Main.panel.contains(menu.sourceActor))
        return 'panel-menus';
    return 'menus';
}

class MenuElement extends Element {
    enable() {
        this.hookAfter(PopupMenu.PopupMenu.prototype, 'open', menu => {
            if (menu.box && menuKind(menu) === this.id)
                this.attach(menu.box);
        });
    }
}

export class QuickSettingsElement extends MenuElement {
    static id = 'quick-settings';
}

export class CalendarElement extends MenuElement {
    static id = 'calendar';
}

export class PanelMenusElement extends MenuElement {
    static id = 'panel-menus';
}

export class MenusElement extends MenuElement {
    static id = 'menus';
}

// The submenus that open inside quick settings (Wi-Fi, Bluetooth…) are built
// together with quick settings; they are found each time it opens.
export class QuickSettingsSubmenusElement extends Element {
    static id = 'quick-settings-submenus';

    enable() {
        this.hookAfter(PopupMenu.PopupMenu.prototype, 'open', menu => {
            if (menuKind(menu) !== 'quick-settings')
                return;
            // They live in an overlay next to the main box, not inside it.
            const root = menu._overlay ?? menu._boxPointer ?? menu.box;
            for (const box of findByStyleClass(root, 'quick-toggle-menu'))
                this.attach(box);
        });
    }
}

// The notification cards listed inside the calendar menu.
export class CalendarMessagesElement extends Element {
    static id = 'calendar-messages';

    enable() {
        this.hookAfter(PopupMenu.PopupMenu.prototype, 'open', menu => {
            if (menuKind(menu) !== 'calendar')
                return;
            for (const card of findByStyleClass(menu.box, 'message'))
                this.attach(card, {styleOverride: FLAT});
        });
    }
}

export class NotificationsElement extends Element {
    static id = 'notifications';

    enable() {
        const bin = Main.messageTray._bannerBin;
        if (!bin)
            return;
        bin.connectObject('child-added', (_bin, banner) => this.attach(banner), this);
        for (const banner of bin.get_children())
            this.attach(banner);
    }

    disable() {
        Main.messageTray._bannerBin?.disconnectObject(this);
        super.disable();
    }
}

export class OsdElement extends Element {
    static id = 'osd';

    enable() {
        this.hookAfter(OsdWindow.OsdWindow.prototype, 'show', osd => this.attach(osd._hbox));
    }
}

export class SwitchersElement extends Element {
    static id = 'switchers';

    enable() {
        this.hookAfter(SwitcherPopup.SwitcherPopup.prototype, 'show', (popup, shown) => {
            if (shown && popup._switcherList)
                this.attach(popup._switcherList);
        });
    }
}

export class WorkspaceSwitcherElement extends Element {
    static id = 'workspace-switcher';

    enable() {
        this.hookAfter(WorkspaceSwitcherPopup.WorkspaceSwitcherPopup.prototype, 'display', popup => {
            for (const monitorPopup of popup.get_children()) {
                if (monitorPopup._list)
                    this.attach(monitorPopup._list);
            }
        });
    }
}

export class DialogsElement extends Element {
    static id = 'dialogs';

    enable() {
        this.hookAfter(ModalDialog.ModalDialog.prototype, 'open', dialog => {
            const box = dialog.dialogLayout?._dialog;
            if (box)
                this.attach(box);
            if (this.context.settings.get_boolean('dialogs-behind'))
                this._blurBehind(dialog);
        });
    }

    ownsKey(key) {
        return key === 'dialogs-behind';
    }

    onOwnSetting() {
        // Applies to the next dialog; an open one keeps what it has.
    }

    // Dialogs that dim the screen (log out, power off, passwords…) get the
    // screen behind the dimming blurred too: a see-through placeholder under
    // the dimming, drawn as dynamic glass, that goes away with the dialog.
    _blurBehind(dialog) {
        const lightbox = dialog._lightbox;
        if (!lightbox || dialog._aeroBlurBehind)
            return;
        const placeholder = new St.Widget({name: 'aero-blur-dialog-backdrop', reactive: false});
        placeholder.add_constraint(new Clutter.BindConstraint({
            source: dialog,
            coordinate: Clutter.BindCoordinate.SIZE,
        }));
        dialog.insert_child_below(placeholder, lightbox);
        dialog._aeroBlurBehind = placeholder;
        placeholder.connect('destroy', () => {
            if (dialog._aeroBlurBehind === placeholder)
                delete dialog._aeroBlurBehind;
        });
        this.attach(placeholder, {
            replace: true,
            keepStyle: true,
            styleOverride: FLAT,
            optionsOverride: {mode: 'dynamic', radius: 0},
        });
    }

    disable() {
        // Placeholders behind open dialogs go away with the glass.
        for (const attachment of this.attachments) {
            if (attachment.target.name === 'aero-blur-dialog-backdrop') {
                const placeholder = attachment.target;
                this.detach(placeholder);
                placeholder.destroy();
            }
        }
        super.disable();
    }
}

export class CandidatesElement extends Element {
    static id = 'candidates';

    // The input method's candidate window lives as long as the Shell and is
    // only destroyed after the Shell's JavaScript has shut down. So it only
    // carries the glass while it is shown, never at the very end.
    enable() {
        this._popup = IBusManager.getIBusManager()?._candidatePopup ?? null;
        if (!this._popup)
            return;
        this._popup.connectObject('notify::visible', () => this._sync(), this);
        this._sync();
    }

    _sync() {
        const content = this._popup?.bin?.get_child?.();
        if (!content)
            return;
        if (this._popup.visible)
            this.attach(content);
        else
            this.detach(content);
    }

    disable() {
        this._popup?.disconnectObject(this);
        this._popup = null;
        super.disable();
    }
}

export class ResizePopupElement extends Element {
    static id = 'resize-popup';

    // The size hint shown while resizing a terminal-like window.
    enable() {
        this.hookAfter(WindowManager.WindowManager.prototype, '_showResizePopup', wm => {
            if (wm._resizePopup)
                this.attach(wm._resizePopup);
        });
    }
}
