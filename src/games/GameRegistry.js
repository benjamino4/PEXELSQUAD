/**
 * GameRegistry.js — Central plugin registry for PIXEL SQUID arena mini-games.
 * Required module contract:
 *   init(arena, crowd, state)
 *   update(dt, input)
 *   render(ctx, camera)
 *   validateMove(prev, next, dt)
 *   getPlayerStatus(player)
 *   getRoundResult()
 *   cleanup()
 */

const REQUIRED_METHODS = [
  'init',
  'update',
  'render',
  'validateMove',
  'getPlayerStatus',
  'getRoundResult',
  'cleanup',
];

const modules = new Map();

export const GameRegistry = {
  register(id, moduleDef) {
    if (!id || typeof moduleDef !== 'object') {
      throw new Error(`Invalid game module registration for "${id}"`);
    }
    for (const method of REQUIRED_METHODS) {
      if (typeof moduleDef[method] !== 'function') {
        throw new Error(`Game module "${id}" missing required method "${method}()"`);
      }
    }
    modules.set(id, moduleDef);
    return moduleDef;
  },

  get(id) {
    return modules.get(id) || null;
  },

  list() {
    return Array.from(modules.keys());
  },
};
