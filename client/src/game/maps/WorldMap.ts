/**
 * Hand-built 20×20 map for the vertical slice.
 *
 * The map uses semantic kinds defined in `WorldTileIds.ts` and collision
 * data in `CollisionMap.ts`. We assemble it here, in code, instead
 * of trying to hand-author a Tiled `.json`, so the data lives next to
 * the rest of the game logic and is unit-testable.
 *
 * Visual layout (rows top → bottom, columns left → right):
 *
 *   ┌──────────────────────────────────────────┐  y=0
 *   │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓                  │
 *   │ ▓  ░░░░░░░░░░░░░░░    B B             │  trees along the top
 *   │ ▓  ░░░░░░░░░░░░░░░    B B             │
 *   │ ▓  ░░PATH  PATH ░░░░░  B B             │  central path
 *   │ ▓  ░░PATH  PATH ░░░░░  B B             │
 *   │ ▓  ░░░░░░░░░░░░░░░    B B             │  spawn player on grass
 *   │ ▓  ░░░░░░░░░░░░░░░    B B             │  spawn slime mid
 *   │ ▓  ░░░░░░░░░░░░░░░    B B             │  spawn coin right
 *   │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓                  │
 *   └──────────────────────────────────────────┘  y=19
 *
 * The collision grid is hand-tuned to match the obstacles.
 */

import { WorldTileIds, type WorldTileId } from './WorldTileIds';
import { CollisionMap, type CollisionGrid } from './CollisionMap';

export const WORLD_WIDTH = 20;
export const WORLD_HEIGHT = 20;

type TileRow = ReadonlyArray<WorldTileId>;
type TileMap = ReadonlyArray<TileRow>;

const fill = (value: WorldTileId, count: number): TileRow => {
  const out: WorldTileId[] = [];
  for (let i = 0; i < count; i++) {
    out.push(value);
  }
  return out;
};

const mix = (count: number, ...values: WorldTileId[]): TileRow => {
  const out: WorldTileId[] = [];
  for (let i = 0; i < count; i++) {
    out.push(values[i % values.length]!);
  }
  return out;
};

const grassRow = (variant: 'plain' | 'borders'): TileRow => {
  if (variant === 'borders') {
    return [
      WorldTileIds.grass, WorldTileIds.grass, ...fill(WorldTileIds.grassAlt, 16), WorldTileIds.grass, WorldTileIds.grass,
    ];
  }
  return mix(20, WorldTileIds.grass, WorldTileIds.grassAlt);
};

const grassRowWithTreeLeft: TileRow = [
  WorldTileIds.treeTop, WorldTileIds.treeTop,
  ...fill(WorldTileIds.grassAlt, 16),
  WorldTileIds.grass, WorldTileIds.grass,
];

const grassRowWithTreeRight: TileRow = [
  WorldTileIds.grass, WorldTileIds.grass,
  ...fill(WorldTileIds.grassAlt, 16),
  WorldTileIds.treeTop, WorldTileIds.treeTop,
];

const grassRowWithBushes: TileRow = [
  WorldTileIds.grass, WorldTileIds.grass,
  WorldTileIds.bush, WorldTileIds.bush,
  ...fill(WorldTileIds.grassAlt, 14),
  WorldTileIds.grass, WorldTileIds.grass,
];

const grassRowWithPathIn = (): TileRow => [
  WorldTileIds.grass, WorldTileIds.grass,
  ...fill(WorldTileIds.path, 8),
  ...fill(WorldTileIds.grassAlt, 8),
  WorldTileIds.grass, WorldTileIds.grass,
];

const grassRowWithPathOut = (): TileRow => [
  WorldTileIds.grass, WorldTileIds.grass,
  ...fill(WorldTileIds.grassAlt, 8),
  ...fill(WorldTileIds.path, 8),
  WorldTileIds.grass, WorldTileIds.grass,
];

const borderTop: TileRow = [
  ...fill(WorldTileIds.grassEdge, 2),
  ...fill(WorldTileIds.grassEdge, 16),
  ...fill(WorldTileIds.grassEdge, 2),
];

const borderBottom: TileRow = [
  ...fill(WorldTileIds.grassEdge, 20),
];

const GROUND_TILES: TileMap = [
  borderTop,                                        // 0
  borderTop,                                        // 1
  grassRowWithTreeLeft,                             // 2
  grassRowWithTreeLeft,                             // 3
  grassRowWithPathIn(),                             // 4
  grassRowWithPathIn(),                             // 5
  grassRowWithBushes,                               // 6
  grassRow('plain'),                                // 7
  grassRow('plain'),                                // 8
  grassRow('plain'),                                // 9
  grassRowWithPathOut(),                            // 10
  grassRowWithPathOut(),                            // 11
  grassRowWithTreeRight,                            // 12
  grassRowWithTreeRight,                            // 13
  grassRowWithTreeRight,                            // 14
  grassRowWithTreeRight,                            // 15
  grassRowWithTreeRight,                            // 16
  borderBottom,                                     // 17
  borderBottom,                                     // 18
  borderBottom,                                     // 19
];

if (GROUND_TILES.length !== WORLD_HEIGHT) {
  throw new Error(`World map has ${GROUND_TILES.length} rows, expected ${WORLD_HEIGHT}`);
}
for (const row of GROUND_TILES) {
  if (row.length !== WORLD_WIDTH) {
    throw new Error(`World map row has ${row.length} columns, expected ${WORLD_WIDTH}`);
  }
}

export const GROUND_MAP: TileMap = GROUND_TILES;

/**
 * Collision grid matching `GROUND_MAP`. A `true` cell blocks movement.
 * Trees, bushes and water block; grass, path and decoration do not.
 */
const COLLISION_GRID: CollisionGrid = (() => {
  const grid: boolean[][] = [];
  for (let y = 0; y < WORLD_HEIGHT; y++) {
    const row: boolean[] = [];
    const groundRow = GROUND_TILES[y]!;
    for (let x = 0; x < WORLD_WIDTH; x++) {
      const tile = groundRow[x]!;
      row.push(isSolidTile(tile));
    }
    grid.push(row);
  }
  return grid;
})();

export const COLLISION_MAP: CollisionMap = new CollisionMap(COLLISION_GRID);

function isSolidTile(tile: WorldTileId): boolean {
  return (
    tile === WorldTileIds.treeTop
    || tile === WorldTileIds.bush
    || tile === WorldTileIds.water
  );
}

/** Default spawn point for the player (centre of the map). */
export const PLAYER_SPAWN: { tileX: number; tileY: number } = { tileX: 5, tileY: 8 };

/** Spawn point for the slime (a few tiles east of the player). */
export const SLIME_SPAWN: { tileX: number; tileY: number } = { tileX: 12, tileY: 8 };

/** Spawn point for the coin pickup (further east, near the trees). */
export const COIN_SPAWN: { tileX: number; tileY: number } = { tileX: 15, tileY: 10 };
