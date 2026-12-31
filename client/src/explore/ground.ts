import { cavern, surface } from './havenreach';
import type { Pack } from './loot';
import type { Tile } from './motion';

export type GroundRef = { side: 'ground'; id: number; tile: Tile; path?: number[] };
export type Pile = { ref: GroundRef; items: Pack };
export const GROUND_SLOTS = 20;

export function groundKey({ id, tile }: GroundRef): string {
  return [id, tile.x, tile.y].join(':');
}

export function validGround(ref: GroundRef): boolean {
  if (ref?.side !== 'ground' || (ref.id !== 0 && ref.id !== 1) || !ref.tile) return false;
  const { x, y } = ref.tile;
  const { terrain, stair } = ref.id === 0 ? surface : cavern;
  return (
    Number.isSafeInteger(x) &&
    Number.isSafeInteger(y) &&
    terrain.canStandAt(x, y) &&
    (x !== stair.x || y !== stair.y)
  );
}
