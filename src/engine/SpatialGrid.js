/**
 * SpatialGrid.js — Lightweight zero-allocation spatial hash grid for fast
 * viewport + margin culling of up to 500 arena players.
 */

import { WORLD_HEIGHT, WORLD_WIDTH } from '../config/constants.js';

export function createSpatialGrid(cellSize = 240, worldW = WORLD_WIDTH, worldH = WORLD_HEIGHT) {
  const cols = Math.max(1, Math.ceil(worldW / cellSize));
  const rows = Math.max(1, Math.ceil(worldH / cellSize));
  const cells = new Array(cols * rows);
  for (let i = 0; i < cells.length; i++) {
    cells[i] = [];
  }

  return {
    cellSize,
    cols,
    rows,
    worldW,
    worldH,

    rebuild(players) {
      for (let i = 0; i < cells.length; i++) {
        cells[i].length = 0;
      }
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        const cx = Math.max(0, Math.min(cols - 1, (p.x / cellSize) | 0));
        const cy = Math.max(0, Math.min(rows - 1, (p.y / cellSize) | 0));
        cells[cy * cols + cx].push(p);
      }
    },

    queryRectInto(left, top, right, bottom, out) {
      const c0 = Math.max(0, Math.min(cols - 1, (left / cellSize) | 0));
      const c1 = Math.max(0, Math.min(cols - 1, (right / cellSize) | 0));
      const r0 = Math.max(0, Math.min(rows - 1, (top / cellSize) | 0));
      const r1 = Math.max(0, Math.min(rows - 1, (bottom / cellSize) | 0));
      let count = 0;
      for (let r = r0; r <= r1; r++) {
        const rowOff = r * cols;
        for (let c = c0; c <= c1; c++) {
          const bucket = cells[rowOff + c];
          for (let k = 0; k < bucket.length; k++) {
            out[count++] = bucket[k];
          }
        }
      }
      out.length = count;
      return count;
    },
  };
}
