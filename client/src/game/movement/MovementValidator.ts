/**
 * Movement validator.
 *
 * Decides whether an entity can move to a given tile. The validator is
 * deliberately independent of Phaser: it only knows about the collision
 * map and the set of currently-occupied tiles, so it can be unit-tested
 * with plain TypeScript.
 *
 * The slice tracks "blocking" tiles via the entities themselves: the
 * player, the monster and the world item all expose a `position` and
 * an `id`. The validator asks the registered blockers whether a given
 * tile is occupied and only allows movement when the answer is no.
 */

import type { TilePosition } from '../types/GridTypes';
import { CollisionMap } from '../maps/CollisionMap';

export interface TileBlocker {
  readonly id: string;
  readonly position: TilePosition;
  readonly blocksMovement: boolean;
  readonly isAlive: boolean;
}

export class MovementValidator {
  private readonly collision: CollisionMap;
  private readonly blockers: TileBlocker[];

  constructor(collision: CollisionMap, blockers: TileBlocker[] = []) {
    this.collision = collision;
    this.blockers = blockers;
  }

  public withBlockers(blockers: TileBlocker[]): MovementValidator {
    return new MovementValidator(this.collision, blockers);
  }

  public canMoveTo(target: TilePosition, ignoreId?: string): boolean {
    if (!this.collision.canStandAt(target.tileX, target.tileY)) {
      return false;
    }
    for (const blocker of this.blockers) {
      if (!blocker.blocksMovement || !blocker.isAlive) {
        continue;
      }
      if (ignoreId !== undefined && blocker.id === ignoreId) {
        continue;
      }
      if (blocker.position.tileX === target.tileX && blocker.position.tileY === target.tileY) {
        return false;
      }
    }
    return true;
  }

  public getBlockerAt(tile: TilePosition, ignoreId?: string): TileBlocker | null {
    for (const blocker of this.blockers) {
      if (!blocker.blocksMovement || !blocker.isAlive) {
        continue;
      }
      if (ignoreId !== undefined && blocker.id === ignoreId) {
        continue;
      }
      if (blocker.position.tileX === tile.tileX && blocker.position.tileY === tile.tileY) {
        return blocker;
      }
    }
    return null;
  }
}
