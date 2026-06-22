/**
 * Shared geometry / movement types.
 *
 * Keeping these out of any single module means `Player`, `Monster`,
 * `CombatSystem` and `MovementValidator` all agree on the same vocabulary
 * without circular imports.
 */

import type { DirectionName } from '../movement/Direction';

export interface TilePosition {
  readonly tileX: number;
  readonly tileY: number;
}

export interface PixelPosition {
  readonly pixelX: number;
  readonly pixelY: number;
}

export type EntityKind = 'player' | 'monster' | 'item';

export interface CombatantSnapshot {
  readonly id: string;
  readonly kind: EntityKind;
  readonly position: TilePosition;
  readonly direction: DirectionName;
  readonly health: number;
  readonly maxHealth: number;
}

export type Facing = DirectionName;
