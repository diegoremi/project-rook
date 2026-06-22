import { describe, it, expect } from 'vitest';
import { MovementValidator, type TileBlocker } from '../src/game/movement/MovementValidator';
import { CollisionMap } from '../src/game/maps/CollisionMap';

function blocker(id: string, x: number, y: number, blocks = true, alive = true): TileBlocker {
  return {
    id,
    position: { tileX: x, tileY: y },
    blocksMovement: blocks,
    isAlive: alive,
  };
}

describe('MovementValidator', () => {
  it('rejects moves outside the map', () => {
    const map = CollisionMap.empty(4, 4);
    const validator = new MovementValidator(map, []);
    expect(validator.canMoveTo({ tileX: -1, tileY: 0 })).toBe(false);
    expect(validator.canMoveTo({ tileX: 4, tileY: 0 })).toBe(false);
    expect(validator.canMoveTo({ tileX: 0, tileY: -1 })).toBe(false);
    expect(validator.canMoveTo({ tileX: 0, tileY: 4 })).toBe(false);
  });

  it('rejects moves into a blocked tile', () => {
    const grid = [
      [false, false, false],
      [false, true, false],
      [false, false, false],
    ];
    const map = new CollisionMap(grid);
    const validator = new MovementValidator(map, []);
    expect(validator.canMoveTo({ tileX: 1, tileY: 1 })).toBe(false);
    expect(validator.canMoveTo({ tileX: 0, tileY: 1 })).toBe(true);
  });

  it('rejects moves into an occupied tile', () => {
    const map = CollisionMap.empty(4, 4);
    const blockers = [blocker('m1', 1, 1)];
    const validator = new MovementValidator(map, blockers);
    expect(validator.canMoveTo({ tileX: 1, tileY: 1 })).toBe(false);
    expect(validator.canMoveTo({ tileX: 1, tileY: 0 })).toBe(true);
  });

  it('ignores blockers that do not block movement', () => {
    const map = CollisionMap.empty(4, 4);
    const blockers = [blocker('item', 1, 1, false)];
    const validator = new MovementValidator(map, blockers);
    expect(validator.canMoveTo({ tileX: 1, tileY: 1 })).toBe(true);
  });

  it('ignores dead blockers', () => {
    const map = CollisionMap.empty(4, 4);
    const blockers = [blocker('m1', 1, 1, true, false)];
    const validator = new MovementValidator(map, blockers);
    expect(validator.canMoveTo({ tileX: 1, tileY: 1 })).toBe(true);
  });

  it('lets the moving entity ignore its own tile', () => {
    const map = CollisionMap.empty(4, 4);
    const blockers = [blocker('m1', 1, 1)];
    const validator = new MovementValidator(map, blockers);
    expect(validator.canMoveTo({ tileX: 1, tileY: 1 }, 'm1')).toBe(true);
  });

  it('withBlockers returns a new validator with a different blocker set', () => {
    const map = CollisionMap.empty(4, 4);
    const first = new MovementValidator(map, [blocker('a', 1, 1)]);
    const second = first.withBlockers([blocker('b', 2, 2)]);
    expect(first.canMoveTo({ tileX: 1, tileY: 1 })).toBe(false);
    expect(first.canMoveTo({ tileX: 2, tileY: 2 })).toBe(true);
    expect(second.canMoveTo({ tileX: 1, tileY: 1 })).toBe(true);
    expect(second.canMoveTo({ tileX: 2, tileY: 2 })).toBe(false);
  });

  it('getBlockerAt returns the blocker standing on a tile', () => {
    const map = CollisionMap.empty(4, 4);
    const blockers = [blocker('m1', 1, 1)];
    const validator = new MovementValidator(map, blockers);
    expect(validator.getBlockerAt({ tileX: 1, tileY: 1 })?.id).toBe('m1');
    expect(validator.getBlockerAt({ tileX: 0, tileY: 0 })).toBeNull();
  });
});
