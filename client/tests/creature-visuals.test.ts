import { describe, expect, it } from 'vitest';
import { directionFromDelta } from '../src/game/movement/Direction';
import { GeometricPalette } from '../src/game/rendering/geometric-palette';

describe('creature geometry', () => {
  it('keeps the four logical directions independent of sprite frames', () => {
    expect(directionFromDelta(0, -1)).toBe('up');
    expect(directionFromDelta(0, 1)).toBe('down');
    expect(directionFromDelta(1, 0)).toBe('right');
    expect(directionFromDelta(-1, 0)).toBe('left');
    expect(directionFromDelta(1, 1)).toBeNull();
  });

  it('uses the fixed creature palette', () => {
    expect(GeometricPalette.creature).toBe(0xf85149);
    expect(GeometricPalette.creatureOutline).toBe(0xffa198);
  });
});
