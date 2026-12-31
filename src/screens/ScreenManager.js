/**
 * ScreenManager.js — Manages screen lifecycle and smooth fade transitions
 * across Home, Customize, Lobby, Arena, Result, Leaderboard, Profile, and Shop.
 */

export function createScreenManager(rootEl) {
  const registry = new Map();
  let currentId = null;
  let currentInstance = null;
  let currentEl = null;

  return {
    register(id, factory) {
      registry.set(id, factory);
    },

    getCurrentId() {
      return currentId;
    },

    go(id, params = {}) {
      const factory = registry.get(id);
      if (!factory) {
        throw new Error(`Unknown screen "${id}"`);
      }

      // Cleanly unmount previous screen
      if (currentInstance && typeof currentInstance.unmount === 'function') {
        try {
          currentInstance.unmount();
        } catch (err) {
          console.error('Screen unmount error:', err);
        }
      }
      // Immediately prune any earlier leaving screens so rapid navigation never stacks
      rootEl.querySelectorAll('.screen-view.is-leaving').forEach((el) => {
        if (el.parentNode) el.parentNode.removeChild(el);
      });

      if (currentEl) {
        const oldEl = currentEl;
        oldEl.classList.remove('is-active');
        oldEl.classList.add('is-leaving');
        window.setTimeout(() => {
          if (oldEl.parentNode) oldEl.parentNode.removeChild(oldEl);
        }, 160);
      }

      const container = document.createElement('section');
      const isFullBleed = id === 'home' || id === 'arena' || id === 'lobby' || id === 'tournamentLobby';
      container.className = isFullBleed ? 'screen-view screen-view--fullbleed' : 'screen-view';
      container.dataset.screen = id;
      rootEl.appendChild(container);

      const instance = factory(container, this, params) || {};
      currentId = id;
      currentInstance = instance;
      currentEl = container;

      if (typeof instance.mount === 'function') {
        instance.mount(params);
      }

      requestAnimationFrame(() => {
        container.classList.add('is-active');
      });

      return instance;
    },
  };
}
