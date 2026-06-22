/**
 * Game-wide configuration constants.
 *
 * Anything that controls the playable look-and-feel (sizes, speeds,
 * cooldowns, palette) lives here so tuning happens in a single file.
 *
 * The numbers below are intentionally small and were chosen so the
 * vertical slice feels like a Tibia-style RPG:
 *
 *   - one tile step takes ~250 ms (snappy but readable),
 *   - attacks land once per second,
 *   - the camera follows the player with a tight 0.1 lerp.
 */

import { TILE_SIZE } from './geometry';

export const GameConfig = {
  tileSize: TILE_SIZE,
  cameraZoom: 2,
  moveStepMs: 250,
  attackCooldownMs: 1000,
  hitFlashMs: 220,
  monsterDeathMs: 700,
  monsterWanderIntervalMs: 1800,
  monsterWanderChance: 0.5,
  player: {
    maxHealth: 100,
    attack: 12,
    defense: 4,
  },
  monster: {
    slime: {
      maxHealth: 30,
      attack: 4,
      defense: 0,
      aggroRange: 1,
      xpReward: 12,
    },
  },
  inventoryCapacity: 16,
} as const;

export type GameConfigShape = typeof GameConfig;
