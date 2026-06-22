/**
 * Centralised map tile IDs.
 *
 * Tiles are semantic names, not indices in an image sheet. The renderer maps
 * these names to primitive fills and outlines at runtime.
 */

export const WorldTileIds = {
  /** Full grass tile used as the walkable ground. */
  grass: 'grass',
  /** Slight grass variation used to break the floor monotony. */
  grassAlt: 'grass-alt',
  /** Grass tile that includes a small cliff border. Used decoratively. */
  grassEdge: 'grass-edge',
  /** Full sand tile used for paths. */
  path: 'path',
  /** Sand tile with a slight colour shift for variation. */
  pathAlt: 'path-alt',
  /** Sand tile that borders grass (used at the path/grass interface). */
  pathBorder: 'path-border',
  /** Decorative water tile from a different biome; not walkable. */
  water: 'water',
  /** Tree top tile (sits on a separate Objects layer, not walkable). */
  treeTop: 'tree',
  /** Decorative bush/rock tile (Objects layer, not walkable). */
  bush: 'bush',
} as const;

export type WorldTileId = (typeof WorldTileIds)[keyof typeof WorldTileIds];

/** Tiles that are considered solid for the purpose of blocking movement. */
export const COLLIDING_TILES: ReadonlySet<WorldTileId> = new Set<WorldTileId>([
  WorldTileIds.treeTop,
  WorldTileIds.bush,
  WorldTileIds.water,
]);
