// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/elements/popups.js — Shell popups: quick settings, calendar, top bar
// menus, other Shell menus, notification banners, on-screen displays,
// switchers and dialogs.
//
// The glass is put on a popup the first time it opens and stays until the
// popup is destroyed or the element is switched off. A closed popup is not
// painted, so its glass costs nothing.

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as OsdWindow from 'resource:///org/gnome/shell/ui/osdWindow.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as SwitcherPopup from 'resource:///org/gnome/shell/ui/switcherPopup.js';
import * as WorkspaceSwitcherPopup from 'resource:///org/gnome/shell/ui/workspaceSwitcherPopup.js';

import {Element} from './base.js';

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
        });
    }
}
