import { describe, expect, it } from 'vitest';
import { adjacentId, closestHit } from '../src/game/entities/picking';

describe('adjacentId', () => {
  it('prefers the current tile over neighbors and keeps the first match on ties', () => {
    const entities = new Map([
      ['diagonal', { tileX: 2, tileY: 2 }],
      ['west', { tileX: 2, tileY: 3 }],
    ]);
    expect(adjacentId(entities, 3, 3)).toBe('diagonal');
    entities.set('here', { tileX: 3, tileY: 3 });
    entities.set('also here', { tileX: 3, tileY: 3 });
    expect(adjacentId(entities, 3, 3)).toBe('here');
  });

  it('returns no match beyond one tile', () => {
    const entities = new Map([['far', { tileX: 3, tileY: 1 }]]);
    expect(adjacentId(entities, 3, 3)).toBeNull();
  });
});

describe('closestHit', () => {
  it('includes the circular boundary but excludes points outside it', () => {
    const target = { pixelX: 13, pixelY: 14 };
    expect(closestHit([target], 10, 10, 5)).toBe(target);
    expect(closestHit([target], 10, 10, 4)).toBeNull();
  });

  it('picks the nearest visible entity, with the last one winning ties', () => {
    const left = { pixelX: 9, pixelY: 10 };
    const right = { pixelX: 11, pixelY: 10 };
    const far = { pixelX: 12, pixelY: 10 };
    expect(closestHit([left, right, far], 10, 10, 5)).toBe(right);
  });
});
