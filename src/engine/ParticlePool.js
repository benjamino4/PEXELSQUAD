/**
 * ParticlePool.js — Zero-GC fixed-size ring buffer pool (max 80 active,
 * capped to 40 in LOW quality mode) for ultra low-end 2GB RAM devices.
 */

import { LOW_PARTICLES_CAP, MAX_PARTICLES, PARTICLE_LIFETIME } from '../config/constants.js';

export function createParticlePool(capacity = MAX_PARTICLES) {
  const cap = Math.max(1, Math.min(MAX_PARTICLES, Math.floor(capacity)));
  const pool = new Array(cap);
  for (let i = 0; i < cap; i++) {
    pool[i] = {
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: PARTICLE_LIFETIME,
      color: '#FF2D7A',
      size: 4,
    };
  }

  let cursor = 0;
  let activeLimit = cap;
  let activeCount = 0;
  const paletteBuf = ['#FF2D7A', '#FFB800', '#FFFFFF', '#00B86B'];

  return {
    items: pool,
    capacity: cap,

    setQualityMode(mode) {
      activeLimit = mode === 'LOW' ? Math.min(cap, LOW_PARTICLES_CAP) : cap;
      if (activeCount > activeLimit) {
        let seen = 0;
        for (let i = 0; i < pool.length; i++) {
          if (!pool[i].active) continue;
          seen += 1;
          if (seen > activeLimit) {
            pool[i].active = false;
            activeCount -= 1;
          }
        }
      }
    },

    getActiveCount() {
      return activeCount;
    },

    clear() {
      for (let i = 0; i < pool.length; i++) {
        pool[i].active = false;
      }
      cursor = 0;
      activeCount = 0;
    },

    spawnConfettiBurst(x, y, accentColor = '#00B86B', rng = Math.random, count = 8) {
      paletteBuf[3] = accentColor;
      const limit = Math.max(1, activeLimit);
      for (let i = 0; i < count; i++) {
        const pt = pool[cursor];
        cursor = (cursor + 1) % limit;
        if (!pt.active) activeCount += 1;
        const angle = rng() * Math.PI * 2;
        const speed = 45 + rng() * 115;
        pt.active = true;
        pt.x = x;
        pt.y = y;
        pt.vx = Math.cos(angle) * speed;
        pt.vy = Math.sin(angle) * speed - 30;
        pt.life = PARTICLE_LIFETIME;
        pt.maxLife = PARTICLE_LIFETIME;
        pt.color = paletteBuf[Math.floor(rng() * 4)];
        pt.size = 3 + Math.floor(rng() * 3);
      }
    },

    spawnTrailSpark(x, y, color = '#FFD700', rng = Math.random) {
      const limit = Math.max(1, activeLimit);
      const pt = pool[cursor];
      cursor = (cursor + 1) % limit;
      if (!pt.active) activeCount += 1;
      pt.active = true;
      pt.x = x + (rng() - 0.5) * 8;
      pt.y = y + (rng() - 0.5) * 4;
      pt.vx = (rng() - 0.5) * 18;
      pt.vy = 16 + rng() * 18;
      pt.life = 0.28;
      pt.maxLife = 0.28;
      pt.color = color;
      pt.size = 3;
    },

    spawnDustPuff(x, y, rng = Math.random, count = 2) {
      const limit = Math.max(1, activeLimit);
      const dustPalette = ['#ECC78C', '#DFB473', '#F3E2C1', '#C79856'];
      for (let i = 0; i < count; i++) {
        const pt = pool[cursor];
        cursor = (cursor + 1) % limit;
        if (!pt.active) activeCount += 1;
        pt.active = true;
        pt.x = x + (rng() - 0.5) * 12;
        pt.y = y + (rng() - 0.5) * 3;
        pt.vx = (rng() - 0.5) * 26;
        pt.vy = -8 - rng() * 16;
        const life = 0.24 + rng() * 0.14;
        pt.life = life;
        pt.maxLife = life;
        pt.color = dustPalette[Math.floor(rng() * dustPalette.length)];
        pt.size = rng() > 0.45 ? 4 : 3;
      }
    },

    update(dt) {
      let alive = 0;
      for (let i = 0; i < activeLimit; i++) {
        const pt = pool[i];
        if (!pt.active) continue;
        pt.life -= dt;
        if (pt.life <= 0) {
          pt.active = false;
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.92;
        pt.vy = pt.vy * 0.92 + 120 * dt;
        alive += 1;
      }
      activeCount = alive;
    },

    render(ctx, camLeft, camTop, viewW, viewH, zoom) {
      const right = camLeft + viewW + 20;
      const bottom = camTop + viewH + 20;
      const left = camLeft - 20;
      const top = camTop - 20;
      for (let i = 0; i < activeLimit; i++) {
        const pt = pool[i];
        if (!pt.active) continue;
        if (pt.x < left || pt.x > right || pt.y < top || pt.y > bottom) {
          continue;
        }
        const sx = Math.round((pt.x - camLeft) * zoom);
        const sy = Math.round((pt.y - camTop) * zoom);
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.fillRect(sx, sy, pt.size, pt.size);
      }
      ctx.globalAlpha = 1;
    },
  };
}
