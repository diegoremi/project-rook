import { GeometricPalette } from './geometric-palette';

export const SOLID_MAP_TILE_IDS: ReadonlySet<number> = new Set([3, 4]);

export function geometricTileColor(tileId: number): number {
  switch (tileId) {
    case 1:
      return GeometricPalette.ground;
    case 2:
      return GeometricPalette.path;
    case 3:
    case 4:
      return GeometricPalette.obstacle;
    default:
      return GeometricPalette.edge;
  }
}
