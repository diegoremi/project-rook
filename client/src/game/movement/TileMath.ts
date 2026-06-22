/**
 * Tile <-> pixel conversion helpers.
 *
 * Phaser is told the world is sized in tiles, but every sprite stores
 * positions in pixels. Centralising the conversion means the rest of the
 * code never multiplies by `tileSize` directly and a future "bigger tile"
 * change touches only this file.
 */

import type { PixelPosition, TilePosition } from '../types/GridTypes';

export function tileToPixel(
  position: TilePosition,
  tileSize: number,
): PixelPosition {
  return {
    pixelX: position.tileX * tileSize + tileSize / 2,
    pixelY: position.tileY * tileSize + tileSize / 2,
  };
}

export function pixelToTile(
  position: PixelPosition,
  tileSize: number,
): TilePosition {
  return {
    tileX: Math.floor(position.pixelX / tileSize),
    tileY: Math.floor(position.pixelY / tileSize),
  };
}

export function tileToPixelX(tileX: number, tileSize: number): number {
  return tileX * tileSize + tileSize / 2;
}

export function tileToPixelY(tileY: number, tileSize: number): number {
  return tileY * tileSize + tileSize / 2;
}

export function pixelToTileX(pixelX: number, tileSize: number): number {
  return Math.floor(pixelX / tileSize);
}

export function pixelToTileY(pixelY: number, tileSize: number): number {
  return Math.floor(pixelY / tileSize);
}
