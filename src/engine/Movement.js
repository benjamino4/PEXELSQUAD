/**
 * Movement.js — Configurable player movement supporting:
 *   - "arcade_snap" (DEFAULT): integer pixel steps with Math.round each tick for crisp retro feel
 *   - "smooth": floating-point movement
 * Normalizes joystick vectors, uses speed from tunables.playerSpeed,
 * resolves facing from the dominant axis, and clamps to world bounds.
 */

export function normalizeInputVector(ix = 0, iy = 0) {
  const x = Number(ix) || 0;
  const y = Number(iy) || 0;
  const mag = Math.hypot(x, y);
  if (mag < 0.0001) return { x: 0, y: 0, mag: 0 };
  if (mag > 1) return { x: x / mag, y: y / mag, mag: 1 };
  return { x, y, mag };
}

export function resolveFacing(dx, dy, fallback = 'up') {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < 0.001 && ay < 0.001) return fallback;
  if (ax > ay) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'up' : 'down';
}

export function clampToWorldBounds(x, y, worldW, worldH, spriteSize = 36) {
  const maxX = Math.max(0, worldW - spriteSize);
  const maxY = Math.max(0, worldH - spriteSize);
  return {
    x: Math.max(0, Math.min(maxX, x)),
    y: Math.max(0, Math.min(maxY, y)),
  };
}

/**
 * Computes the next candidate player position according to movementMode.
 */
export function computeMovementStep({
  x,
  y,
  inputX,
  inputY,
  dt,
  speed = 130,
  mode = 'arcade_snap',
  worldW = 2400,
  worldH = 2400,
  spriteSize = 36,
  facingFallback = 'up',
}) {
  const vec = normalizeInputVector(inputX, inputY);
  if (vec.mag < 0.02 || dt <= 0) {
    return {
      x,
      y,
      dx: 0,
      dy: 0,
      moved: false,
      dist: 0,
      facing: facingFallback,
    };
  }

  let nextX = x + vec.x * speed * dt;
  let nextY = y + vec.y * speed * dt;

  if (mode === 'arcade_snap') {
    nextX = Math.round(nextX);
    nextY = Math.round(nextY);
  }

  const clamped = clampToWorldBounds(nextX, nextY, worldW, worldH, spriteSize);
  const dx = clamped.x - x;
  const dy = clamped.y - y;
  const dist = Math.hypot(dx, dy);
  const facing = resolveFacing(vec.x, vec.y, facingFallback);

  return {
    x: clamped.x,
    y: clamped.y,
    dx,
    dy,
    moved: dist > 0,
    dist,
    facing,
  };
}
