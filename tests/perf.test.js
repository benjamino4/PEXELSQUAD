import assert from 'node:assert/strict';
import test from 'node:test';
import { createParticlePool } from '../src/engine/ParticlePool.js';
import { PerfConfig, detectLowEndDevice } from '../src/state/PerfConfig.js';

test('detectLowEndDevice identifies low-RAM, low-core, and reduced-motion devices', () => {
  assert.equal(detectLowEndDevice({ navigator: { deviceMemory: 2, hardwareConcurrency: 8 } }), true);
  assert.equal(detectLowEndDevice({ navigator: { deviceMemory: 3, hardwareConcurrency: 8 } }), true);
  assert.equal(detectLowEndDevice({ navigator: { deviceMemory: 8, hardwareConcurrency: 4 } }), true);
  assert.equal(
    detectLowEndDevice({
      navigator: { deviceMemory: 8, hardwareConcurrency: 8 },
      window: { matchMedia: () => ({ matches: true }) },
    }),
    true
  );
  assert.equal(
    detectLowEndDevice({
      navigator: { deviceMemory: 8, hardwareConcurrency: 8 },
      window: { matchMedia: () => ({ matches: false }) },
    }),
    false
  );
});

test('PerfConfig honors AUTO, LITE, and HIGH overrides and resource caps', () => {
  PerfConfig._setAutoLowEndForTest(true);
  PerfConfig.setMode('AUTO');
  assert.equal(PerfConfig.getEffectiveQuality(), 'LITE');
  assert.equal(PerfConfig.isLiteMode(), true);
  assert.equal(PerfConfig.getArenaQualityMode(), 'LOW');
  assert.equal(PerfConfig.getMaxVisibleRivals(), 15);
  assert.equal(PerfConfig.getMaxParticles(), 40);
  assert.equal(PerfConfig.getAiTickHz(), 20);
  assert.equal(PerfConfig.getClampedDpr(2.75), 1);

  PerfConfig.setMode('HIGH');
  assert.equal(PerfConfig.getEffectiveQuality(), 'HIGH');
  assert.equal(PerfConfig.isLiteMode(), false);
  assert.equal(PerfConfig.getArenaQualityMode(), 'HIGH');
  assert.equal(PerfConfig.getMaxParticles(), 80);
  assert.equal(PerfConfig.getAiTickHz(), 60);
  assert.equal(PerfConfig.getClampedDpr(2.75), 1.25);

  PerfConfig._setAutoLowEndForTest(false);
  PerfConfig.setMode('LITE');
  assert.equal(PerfConfig.isLiteMode(), true);
  assert.equal(PerfConfig.getMaxVisibleRivals(), 15);
  assert.equal(PerfConfig.getMaxParticles(), 40);
  assert.equal(PerfConfig.getClampedDpr(2), 1);

  // Restore AUTO
  PerfConfig.setMode('AUTO');
  assert.equal(PerfConfig.isLiteMode(), false);
});

test('ParticlePool enforces <= 40 active cap in LOW mode', () => {
  const pool = createParticlePool(80);
  pool.setQualityMode('LOW');
  for (let i = 0; i < 12; i++) {
    pool.spawnConfettiBurst(100, 100, '#00B86B', () => 0.5, 8);
  }
  assert.ok(pool.getActiveCount() <= 40, `expected <= 40 active particles, got ${pool.getActiveCount()}`);
});
