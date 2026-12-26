/**
 * TelegramBridge.js — Safe wrapper around Telegram Mini App WebApp SDK.
 * Calls ready(), expand(), setHeaderColor("#0B0E14"), requestFullscreen(),
 * and extracts user display name with graceful "Player 42" fallback.
 */

export const TelegramBridge = {
  isTelegram: false,
  user: null,
  playerName: 'Player 42',

  init() {
    try {
      const tg = typeof window !== 'undefined' ? window.Telegram?.WebApp : null;
      if (!tg) {
        this.isTelegram = false;
        this.playerName = 'Player 42';
        return { isTelegram: false, playerName: this.playerName };
      }

      this.isTelegram = true;
      try {
        tg.ready?.();
      } catch {
        // Ignore if mock or unsupported method
      }
      try {
        tg.expand?.();
      } catch {
        // Ignore
      }
      try {
        if (typeof tg.isVersionAtLeast === 'function' && tg.isVersionAtLeast('6.1')) {
          tg.setHeaderColor?.('#0B0E14');
          tg.setBackgroundColor?.('#0B0E14');
        }
      } catch {
        // Older Telegram clients ignore setHeaderColor
      }
      try {
        if (
          typeof tg.requestFullscreen === 'function' &&
          typeof tg.isVersionAtLeast === 'function' &&
          tg.isVersionAtLeast('8.0')
        ) {
          tg.requestFullscreen();
        }
      } catch {
        // Fullscreen optional on desktop / older clients
      }

      const tgUser = tg.initDataUnsafe?.user || null;
      this.user = tgUser;
      const candidate = tgUser?.username
        ? `@${tgUser.username}`
        : tgUser?.first_name || '';
      this.playerName = candidate.trim() || 'Player 42';

      return {
        isTelegram: true,
        playerName: this.playerName,
        user: tgUser,
      };
    } catch {
      this.isTelegram = false;
      this.playerName = 'Player 42';
      return { isTelegram: false, playerName: this.playerName };
    }
  },

  haptic(type = 'light') {
    try {
      const tg = window.Telegram?.WebApp;
      if (!tg?.isVersionAtLeast?.('6.1')) return;
      const hf = tg.HapticFeedback;
      if (!hf) return;
      if (type === 'error' || type === 'success' || type === 'warning') {
        hf.notificationOccurred?.(type);
      } else {
        hf.impactOccurred?.(type);
      }
    } catch {
      // Non-Telegram environments safely no-op
    }
  },

  openInvoice(invoiceUrl, callback) {
    try {
      const tg = typeof window !== 'undefined' ? window.Telegram?.WebApp : null;
      if (tg && typeof tg.openInvoice === 'function' && invoiceUrl && /^https:\/\//.test(invoiceUrl)) {
        tg.openInvoice(invoiceUrl, (status) => {
          callback?.(status);
        });
        return true;
      }
    } catch {
      // Fallback to browser pixel confirm modal
    }
    return false;
  },
};
