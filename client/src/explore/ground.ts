import { hasSight } from './dragons';
import { cavern, surface } from './havenreach';
import type { Pack } from './loot';
import type { Tile } from './motion';

export type GroundRef = { side: 'ground'; id: number; tile: Tile; path?: number[] };
export type Pile = { ref: GroundRef; items: Pack };
export const GROUND_SLOTS = 20;
export const GROUND_REACH = 3;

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

export function withinReach(world: typeof surface, origin: Tile, ref: GroundRef) {
  if (!validGround(ref) || ref.id !== (world === surface ? 0 : 1)) return false;
  const { tile } = ref;
  return (
    Math.max(Math.abs(tile.x - origin.x), Math.abs(tile.y - origin.y)) <= GROUND_REACH &&
    hasSight(origin, tile, (x, y) => world.terrain.canStandAt(x, y))
  );
}
