/**
 * Direction helpers.
 *
 * The game uses four logical directions (`down`, `left`, `right`, `up`).
 * These helpers turn a direction into a tile delta and back, and locate
 * the tile immediately in front of an entity — the tile a melee attack
 * would target.
 */

import type { TilePosition } from '../types/GridTypes';

export const DIRECTION_NAMES = ['down', 'left', 'right', 'up'] as const;
export type DirectionName = (typeof DIRECTION_NAMES)[number];

export const DIRECTION_DELTAS: Readonly<Record<DirectionName, { dx: number; dy: number }>> = {
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
  up: { dx: 0, dy: -1 },
};

export function stepTile(
  position: TilePosition,
  direction: DirectionName,
): TilePosition {
  const delta = DIRECTION_DELTAS[direction];
  return {
    tileX: position.tileX + delta.dx,
    tileY: position.tileY + delta.dy,
  };
}

export function getTileInFront(
  position: TilePosition,
  direction: DirectionName,
): TilePosition {
  return stepTile(position, direction);
}

export function directionFromDelta(dx: number, dy: number): DirectionName | null {
  if (dx === 0 && dy === 1) return 'down';
  if (dx === 0 && dy === -1) return 'up';
  if (dx === 1 && dy === 0) return 'right';
  if (dx === -1 && dy === 0) return 'left';
  return null;
}
