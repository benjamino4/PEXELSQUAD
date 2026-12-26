/**
 * ParticlePool.js — Zero-GC fixed-size ring buffer pool (120 particles)
 * for confetti elimination bursts and sprint trail sparks inside RAF loops.
 */

import { MAX_PARTICLES, PARTICLE_LIFETIME } from '../config/constants.js';

export function createParticlePool(capacity = MAX_PARTICLES) {
  const pool = new Array(capacity);
  for (let i = 0; i < capacity; i++) {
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

  return {
    items: pool,

    clear() {
      for (let i = 0; i < pool.length; i++) {
        pool[i].active = false;
      }
      cursor = 0;
    },

    spawnConfettiBurst(x, y, accentColor = '#00B86B', rng = Math.random, count = 8) {
      const palette = ['#FF2D7A', '#FFB800', '#FFFFFF', accentColor];
      for (let i = 0; i < count; i++) {
        const pt = pool[cursor];
        cursor = (cursor + 1) % pool.length;
        const angle = rng() * Math.PI * 2;
        const speed = 45 + rng() * 115;
        pt.active = true;
        pt.x = x;
        pt.y = y;
        pt.vx = Math.cos(angle) * speed;
        pt.vy = Math.sin(angle) * speed - 30;
        pt.life = PARTICLE_LIFETIME;
        pt.maxLife = PARTICLE_LIFETIME;
        pt.color = palette[Math.floor(rng() * palette.length)];
        pt.size = 3 + Math.floor(rng() * 3);
      }
    },

    spawnTrailSpark(x, y, color = '#FFD700', rng = Math.random) {
      const pt = pool[cursor];
      cursor = (cursor + 1) % pool.length;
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

    update(dt) {
      for (let i = 0; i < pool.length; i++) {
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
      }
    },

    render(ctx, camLeft, camTop, viewW, viewH, zoom) {
      for (let i = 0; i < pool.length; i++) {
        const pt = pool[i];
        if (!pt.active) continue;
        if (
          pt.x < camLeft - 20 ||
          pt.x > camLeft + viewW + 20 ||
          pt.y < camTop - 20 ||
          pt.y > camTop + viewH + 20
        ) {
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
