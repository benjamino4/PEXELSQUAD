/**
 * ScreenManager.js — Manages screen lifecycle and smooth fade transitions
 * across Home, Customize, Lobby, Arena, Result, Leaderboard, Profile, and Shop.
 */

export function createScreenManager(rootEl) {
  const registry = new Map();
  let currentId = null;
  let currentInstance = null;
  let currentEl = null;
  let navToken = 0;

  function clearCurrentScreen() {
    if (currentInstance && typeof currentInstance.unmount === 'function') {
      try {
        currentInstance.unmount();
      } catch (err) {
        console.error('Screen unmount error:', err);
      }
    }
    currentInstance = null;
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
      currentEl = null;
    }
  }

  function mountFactory(id, factory, params, container, token) {
    if (token !== navToken) {
      if (container.parentNode) container.parentNode.removeChild(container);
      return null;
    }
    const instance = factory(container, api, params) || {};
    currentId = id;
    currentInstance = instance;
    currentEl = container;
    if (typeof instance.mount === 'function') {
      instance.mount(params);
    }
    requestAnimationFrame(() => {
      if (token === navToken) {
        container.classList.add('is-active');
      }
    });
    return instance;
  }

  const api = {
    register(id, factory) {
      registry.set(id, { type: 'sync', factory });
    },

    registerLazy(id, loader) {
      registry.set(id, { type: 'lazy', loader, cachedFactory: null });
    },

    getCurrentId() {
      return currentId;
    },

    go(id, params = {}) {
      const entry = registry.get(id);
      if (!entry) {
        throw new Error(`Unknown screen "${id}"`);
      }

      const token = ++navToken;
      clearCurrentScreen();

      const container = document.createElement('section');
      const isFullBleed = id === 'home' || id === 'arena' || id === 'lobby' || id === 'tournamentLobby';
      container.className = isFullBleed ? 'screen-view screen-view--fullbleed' : 'screen-view';
      container.dataset.screen = id;
      rootEl.appendChild(container);

      if (entry.type === 'sync') {
        return mountFactory(id, entry.factory, params, container, token);
      }

      if (entry.cachedFactory) {
        return mountFactory(id, entry.cachedFactory, params, container, token);
      }

      currentId = id;
      currentEl = container;
      currentInstance = null;
      container.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:center;min-height:40vh;padding:24px;font-family:var(--font-mono);font-size:11px;color:#8F9BBF;letter-spacing:0.1em;">LOADING...</div>';
      requestAnimationFrame(() => {
        if (token === navToken) container.classList.add('is-active');
      });

      return entry
        .loader()
        .then((factory) => {
          entry.cachedFactory = factory;
          if (token !== navToken) return null;
          container.innerHTML = '';
          return mountFactory(id, factory, params, container, token);
        })
        .catch((err) => {
          console.error(`Failed to load screen "${id}":`, err);
          if (token === navToken) {
            container.innerHTML =
              '<div style="display:flex;align-items:center;justify-content:center;min-height:40vh;padding:24px;font-family:var(--font-mono);font-size:11px;color:#FF7580;text-align:center;">FAILED TO LOAD SCREEN</div>';
          }
          return null;
        });
    },
  };

  return api;
}
