/**
 * Shared geometry / movement types.
 *
 * Keeping these out of any single module means `Player`, `Monster`,
 * `CombatSystem` and `MovementValidator` all agree on the same vocabulary
 * without circular imports.
 */

export interface TilePosition {
  readonly tileX: number;
  readonly tileY: number;
}

export interface PixelPosition {
  readonly pixelX: number;
  readonly pixelY: number;
}
