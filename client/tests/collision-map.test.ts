import { describe, it, expect } from 'vitest';
import { CollisionMap } from '../src/game/maps/CollisionMap';
import { COLLISION_MAP, GROUND_MAP, WORLD_HEIGHT, WORLD_WIDTH, PLAYER_SPAWN, SLIME_SPAWN, COIN_SPAWN } from '../src/game/maps/WorldMap';
import { WorldTileIds } from '../src/game/maps/WorldTileIds';

describe('CollisionMap', () => {
  it('treats the world bounds correctly', () => {
    expect(COLLISION_MAP.isInBounds(0, 0)).toBe(true);
    expect(COLLISION_MAP.isInBounds(WORLD_WIDTH - 1, WORLD_HEIGHT - 1)).toBe(true);
    expect(COLLISION_MAP.isInBounds(-1, 0)).toBe(false);
    expect(COLLISION_MAP.isInBounds(0, WORLD_HEIGHT)).toBe(false);
    expect(COLLISION_MAP.isInBounds(WORLD_WIDTH, 0)).toBe(false);
  });

  it('reports blocking for the player spawn because it sits on walkable ground', () => {
    expect(COLLISION_MAP.isBlocked(PLAYER_SPAWN.tileX, PLAYER_SPAWN.tileY)).toBe(false);
  });

  it('reports blocking for the tree tile used as decoration', () => {
    // Find any tree tile in the map
    let treeX = -1;
    let treeY = -1;
    for (let y = 0; y < GROUND_MAP.length; y++) {
      for (let x = 0; x < GROUND_MAP[y]!.length; x++) {
        if (GROUND_MAP[y]![x] === WorldTileIds.bush || GROUND_MAP[y]![x] === WorldTileIds.treeTop) {
          treeX = x;
          treeY = y;
          break;
        }
      }
      if (treeX >= 0) break;
    }
    expect(treeX).toBeGreaterThanOrEqual(0);
    expect(COLLISION_MAP.isBlocked(treeX, treeY)).toBe(true);
  });

  it('throws when constructed with inconsistent row widths', () => {
    expect(() => new CollisionMap([
      [false, false],
      [false],
    ])).toThrow();
  });

  it('empty() returns a map of the requested size with no blocks', () => {
    const map = CollisionMap.empty(3, 2);
    expect(map.getWidth()).toBe(3);
    expect(map.getHeight()).toBe(2);
    expect(map.canStandAt(0, 0)).toBe(true);
    expect(map.canStandAt(2, 1)).toBe(true);
  });

  it('every spawn point is walkable', () => {
    expect(COLLISION_MAP.canStandAt(PLAYER_SPAWN.tileX, PLAYER_SPAWN.tileY)).toBe(true);
    expect(COLLISION_MAP.canStandAt(SLIME_SPAWN.tileX, SLIME_SPAWN.tileY)).toBe(true);
    expect(COLLISION_MAP.canStandAt(COIN_SPAWN.tileX, COIN_SPAWN.tileY)).toBe(true);
  });
});
