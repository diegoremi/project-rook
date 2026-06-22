import Phaser from 'phaser';
import { GeometricPalette } from './geometric-palette';
import { geometricTileColor, SOLID_MAP_TILE_IDS } from './geometric-tile-colors';

export { geometricTileColor, SOLID_MAP_TILE_IDS } from './geometric-tile-colors';

/** Draws a Tiled layer without requiring a tileset image. */
export function renderGeometricTileLayer(
  scene: Phaser.Scene,
  map: Phaser.Tilemaps.Tilemap,
  layerName: string,
): Phaser.GameObjects.Graphics {
  const graphics = scene.add.graphics();
  graphics.setDepth(-10);

  const layer = map.getLayer(layerName);
  if (!layer) {
    return graphics;
  }

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const tileId = layer.data[y]?.[x]?.index ?? 0;
      graphics.fillStyle(geometricTileColor(tileId), 1);
      graphics.fillRect(x * map.tileWidth, y * map.tileHeight, map.tileWidth, map.tileHeight);

      if (SOLID_MAP_TILE_IDS.has(tileId)) {
        graphics.lineStyle(2, GeometricPalette.obstacleOutline, 1);
        graphics.strokeRect(
          x * map.tileWidth + 2,
          y * map.tileHeight + 2,
          map.tileWidth - 4,
          map.tileHeight - 4,
        );
      }
    }
  }

  return graphics;
}
