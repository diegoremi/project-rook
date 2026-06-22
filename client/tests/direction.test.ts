import { describe, it, expect } from 'vitest';
import { directionFromDelta, getTileInFront, stepTile, DIRECTION_DELTAS } from '../src/game/movement/Direction';

describe('stepTile', () => {
  it('moves down by one row', () => {
    const next = stepTile({ tileX: 2, tileY: 3 }, 'down');
    expect(next).toEqual({ tileX: 2, tileY: 4 });
  });

  it('moves up by one row', () => {
    const next = stepTile({ tileX: 2, tileY: 3 }, 'up');
    expect(next).toEqual({ tileX: 2, tileY: 2 });
  });

  it('moves left by one column', () => {
    const next = stepTile({ tileX: 2, tileY: 3 }, 'left');
    expect(next).toEqual({ tileX: 1, tileY: 3 });
  });

  it('moves right by one column', () => {
    const next = stepTile({ tileX: 2, tileY: 3 }, 'right');
    expect(next).toEqual({ tileX: 3, tileY: 3 });
  });
});

describe('getTileInFront', () => {
  it('matches stepTile for the same direction', () => {
    const pos = { tileX: 5, tileY: 5 };
    for (const dir of Object.keys(DIRECTION_DELTAS) as Array<keyof typeof DIRECTION_DELTAS>) {
      expect(getTileInFront(pos, dir)).toEqual(stepTile(pos, dir));
    }
  });
});

describe('directionFromDelta', () => {
  it('decodes each cardinal direction', () => {
    expect(directionFromDelta(0, 1)).toBe('down');
    expect(directionFromDelta(0, -1)).toBe('up');
    expect(directionFromDelta(1, 0)).toBe('right');
    expect(directionFromDelta(-1, 0)).toBe('left');
  });

  it('returns null for diagonals and zero', () => {
    expect(directionFromDelta(1, 1)).toBeNull();
    expect(directionFromDelta(0, 0)).toBeNull();
    expect(directionFromDelta(2, 0)).toBeNull();
  });
});
