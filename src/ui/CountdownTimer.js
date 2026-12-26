/**
 * CountdownTimer.js — Single-interval 1/sec monospace countdown timer
 * ("ENDS IN HH:MM:SS") for daily rotating shop deals and starter offers.
 */

export function formatRemainingHMS(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function startCountdownTimer(element, getRemainingMs, options = {}) {
  const prefix = options.prefix ?? 'ENDS IN ';
  const expiredText = options.expiredText ?? 'REFRESHING...';
  const onExpire = options.onExpire || null;

  const paint = () => {
    if (!element) return;
    const ms = getRemainingMs();
    if (ms <= 0) {
      element.textContent = expiredText;
      if (onExpire) onExpire();
      return false;
    }
    element.textContent = `${prefix}${formatRemainingHMS(ms)}`;
    return true;
  };

  paint();
  const id = typeof window !== 'undefined'
    ? window.setInterval(() => {
        const alive = paint();
        if (!alive) window.clearInterval(id);
      }, 1000)
    : null;

  return () => {
    if (id !== null && typeof window !== 'undefined') {
      window.clearInterval(id);
    }
  };
}
