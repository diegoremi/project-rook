import type { PixelPosition, TilePosition } from '../types/GridTypes';

/** Prefer the current tile, then the first neighbor (including diagonals). */
export function adjacentId(
  entities: ReadonlyMap<string, TilePosition>,
  x: number,
  y: number,
): string | null {
  let neighbor: string | null = null;
  for (const [id, entity] of entities) {
    const distance = Math.max(Math.abs(entity.tileX - x), Math.abs(entity.tileY - y));
    if (distance === 0) return id;
    if (distance === 1) neighbor ??= id;
  }
  return neighbor;
}

/** The last entity wins a tie, preserving the existing click priority. */
export function closestHit<T extends PixelPosition>(
  entities: Iterable<T>,
  x: number,
  y: number,
  radius: number,
): T | null {
  let hit: T | null = null;
  let limit = radius * radius;
  for (const entity of entities) {
    const dx = entity.pixelX - x;
    const dy = entity.pixelY - y;
    const distance = dx * dx + dy * dy;
    if (distance <= limit) {
      limit = distance;
      hit = entity;
    }
  }
  return hit;
}
