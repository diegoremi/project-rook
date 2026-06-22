import { describe, it, expect } from 'vitest';
import {
  pixelToTile,
  pixelToTileX,
  pixelToTileY,
  tileToPixel,
  tileToPixelX,
  tileToPixelY,
} from '../src/game/movement/TileMath';

describe('tileToPixel', () => {
  it('centres a tile on its pixel centre', () => {
    const result = tileToPixel({ tileX: 3, tileY: 4 }, 16);
    expect(result.pixelX).toBe(3 * 16 + 8);
    expect(result.pixelY).toBe(4 * 16 + 8);
  });

  it('handles negative tiles', () => {
    const result = tileToPixel({ tileX: -1, tileY: -2 }, 16);
    expect(result.pixelX).toBe(-8);
    expect(result.pixelY).toBe(-24);
  });
});

describe('pixelToTile', () => {
  it('floors pixel coordinates into the containing tile', () => {
    const result = pixelToTile({ pixelX: 24, pixelY: 17 }, 16);
    expect(result.tileX).toBe(1);
    expect(result.tileY).toBe(1);
  });

  it('treats the left/top edge of a tile as belonging to that tile', () => {
    const result = pixelToTile({ pixelX: 16, pixelY: 0 }, 16);
    expect(result.tileX).toBe(1);
    expect(result.tileY).toBe(0);
  });

  it('round-trips through tileToPixel for positive coordinates', () => {
    const original = { tileX: 7, tileY: 9 };
    const back = pixelToTile(tileToPixel(original, 16), 16);
    expect(back).toEqual({ tileX: 7, tileY: 9 });
  });
});

describe('individual axis helpers', () => {
  it('tileToPixelX / tileToPixelY return the centre coordinate', () => {
    expect(tileToPixelX(5, 16)).toBe(88);
    expect(tileToPixelY(5, 16)).toBe(88);
  });

  it('pixelToTileX / pixelToTileY floor the pixel coordinate', () => {
    expect(pixelToTileX(31, 16)).toBe(1);
    expect(pixelToTileY(32, 16)).toBe(2);
  });
});
