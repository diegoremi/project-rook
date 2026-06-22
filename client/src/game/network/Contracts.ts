/**
 * Network-shaped DTOs.
 *
 * The vertical slice runs without a server, but the data structures it
 * builds locally must already match what the .NET backend will broadcast
 * once Phase 1 is in place. The shapes here are the *minimum* the slice
 * needs (no NPC, no chat, no corpse) — they will grow as later phases
 * come online.
 *
 * Identifiers are stable semantic strings such as `player`, `slime`,
 * `sword` and `hit`. The client maps each identifier to a Phaser texture
 * key through `GameStateAdapter` so the wire protocol never has to
 * mention a file path.
 */

import type { DirectionName } from '../movement/Direction';

export interface EntityPositionDto {
  readonly id: string;
  readonly tileX: number;
  readonly tileY: number;
  readonly direction: DirectionName;
}

export interface PlayerStateDto extends EntityPositionDto {
  readonly health: number;
  readonly maxHealth: number;
}

export interface MonsterStateDto extends EntityPositionDto {
  readonly type: string;
  readonly health: number;
  readonly maxHealth: number;
}

export interface WorldItemStateDto extends EntityPositionDto {
  readonly itemId: string;
  readonly itemName: string;
  readonly quantity: number;
}
