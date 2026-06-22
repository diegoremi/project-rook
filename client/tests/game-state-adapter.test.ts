import { describe, expect, it } from 'vitest';
import { SOLID_MAP_TILE_IDS, geometricTileColor } from '../src/game/rendering/geometric-tile-colors';
import { GeometricPalette } from '../src/game/rendering/geometric-palette';

describe('geometric render contract', () => {
  it('uses fixed colors for the four map tile categories', () => {
    expect(geometricTileColor(1)).toBe(GeometricPalette.ground);
    expect(geometricTileColor(2)).toBe(GeometricPalette.path);
    expect(geometricTileColor(3)).toBe(GeometricPalette.obstacle);
    expect(geometricTileColor(4)).toBe(GeometricPalette.obstacle);
  });

  it('marks only obstacle tile IDs as solid', () => {
    expect(SOLID_MAP_TILE_IDS.has(1)).toBe(false);
    expect(SOLID_MAP_TILE_IDS.has(2)).toBe(false);
    expect(SOLID_MAP_TILE_IDS.has(3)).toBe(true);
    expect(SOLID_MAP_TILE_IDS.has(4)).toBe(true);
  });
});
