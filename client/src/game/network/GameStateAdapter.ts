/**
 * Creates network-shaped snapshots from the standalone slice. Rendering is
 * deliberately absent: the wire protocol contains game state, not assets.
 */

import type { PlayerEntity } from '../entities/SlicePlayer';
import type { MonsterEntity } from '../entities/SliceMonster';
import type { WorldItem } from '../entities/SliceWorldItem';
import type {
  MonsterStateDto,
  PlayerStateDto,
  WorldItemStateDto,
} from './Contracts';

export class GameStateAdapter {
  public toPlayerDto(player: PlayerEntity): PlayerStateDto {
    const position = player.position;
    return {
      id: player.id,
      tileX: position.tileX,
      tileY: position.tileY,
      direction: player.direction,
      health: player.healthValue,
      maxHealth: player.maxHealthValue,
    };
  }

  public toMonsterDto(monster: MonsterEntity): MonsterStateDto {
    const position = monster.position;
    return {
      id: monster.id,
      type: monster.type,
      tileX: position.tileX,
      tileY: position.tileY,
      direction: 'down',
      health: monster.healthValue,
      maxHealth: monster.maxHealthValue,
    };
  }

  public toWorldItemDto(item: WorldItem): WorldItemStateDto {
    return {
      id: item.id,
      itemId: item.itemId,
      itemName: item.itemName,
      quantity: item.quantity,
      tileX: item.position.tileX,
      tileY: item.position.tileY,
      direction: 'down',
    };
  }
}
