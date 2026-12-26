/**
 * AdminScreen.js — Hidden admin console (route: ?admin=1 or bot /admin deep link).
 * NOT exposed in normal player navigation.
 * Enforces AdminAuth role permissions and mounts the upgraded inline-button AdminBotPanel.
 */

import { getAdminRole } from '../admin/AdminAuth.js';
import { mountAdminBotPanel } from '../admin/AdminBotPanel.js';
import { Economy } from '../state/Economy.js';
import { GameState } from '../state/GameState.js';
import { renderPixelIcon } from '../ui/PixelIcons.js';

export function AdminScreen(container, nav) {
  let panelHandle = null;

  const render = () => {
    const userId = GameState.telegramId || 'local_super_admin';
    const role = getAdminRole(userId) || (Economy.isAdmin() ? 'super_admin' : null);

    if (!role) {
      container.innerHTML = `
        <div class="topbar">
          <button type="button" class="px-btn topbar-back" id="btnAdmBackDenied">
            ${renderPixelIcon('back', '#FFFFFF', 14)}
            <span>HOME</span>
          </button>
          <h2 class="topbar-title">ADMIN</h2>
        </div>
        <div class="pixel-panel pixel-panel--pink" style="text-align:center;padding:24px;">
          <div style="font-size:10px;color:#FF2D7A;margin-bottom:8px;">ACCESS DENIED</div>
          <div class="muted" style="font-size:8px;line-height:1.5;">
            Authorized admin session required (?admin=1).
          </div>
        </div>
      `;
      container.querySelector('#btnAdmBackDenied').onclick = () => nav.go('home');
      return;
    }

    container.innerHTML = `
      <div class="topbar">
        <button type="button" class="px-btn topbar-back" id="btnAdmBack">
          ${renderPixelIcon('back', '#FFFFFF', 14)}
          <span>HOME</span>
        </button>
        <h2 class="topbar-title">ADMIN</h2>
        <span class="admin-role-badge">${role}</span>
      </div>
      <div id="adminBotPanelRoot"></div>
    `;

    container.querySelector('#btnAdmBack').onclick = () => nav.go('home');
    const rootEl = container.querySelector('#adminBotPanelRoot');
    panelHandle = mountAdminBotPanel(rootEl, {
      userId,
      role,
      onExit: () => nav.go('home'),
    });
  };

  return {
    mount() {
      render();
    },
    unmount() {
      if (panelHandle) {
        panelHandle.destroy();
        panelHandle = null;
      }
    },
  };
}
