import type { PlayerView } from './duo';
import { CORPSE_REACH, withinReach } from './ground';
import { cavern, surface } from './havenreach';
import { applyAction, type Action, type Container } from './inventory-actions';
import { Loot } from './loot';
import { distance, type Tile } from './motion';
import type { Seat } from './room-protocol';

// Use the last authoritative simulation position, including for drag-and-drop
// between containers. A previously opened window is not proof of proximity.
function allowed(loot: Loot, player: PlayerView, action: Action) {
  const { tile, selected, below } = player;
  const corpse = (id: number) => {
    if (!below || !Number.isSafeInteger(id) || !loot.hasCorpse(id)) return false;
    const body = loot.bodies[id].tile;
    return distance(tile, body) <= CORPSE_REACH;
  };
  const canUse = (ref: Container) => {
    if (!ref || !Number.isSafeInteger(ref.id)) return false;
    if (
      ref.path !== undefined &&
      (!Array.isArray(ref.path) || !ref.path.every(Number.isSafeInteger))
    )
      return false;
    switch (ref.side) {
      case 'loot':
        return corpse(ref.id);
      case 'ground':
        return withinReach(below ? cavern : surface, tile, ref);
      case 'pack':
      case 'gear':
        return ref.id === selected;
      case 'stash':
        return ref.id === 0;
      default:
        return false;
    }
  };
  switch (action.type) {
    case 'move':
    case 'gather':
      return canUse(action.from) && canUse(action.to);
    case 'placePack':
      return action.hero === selected && canUse(action.to);
    case 'harvest':
      return action.hero === selected && corpse(action.body);
    case 'take':
      return corpse(action.body) && canUse(action.to);
    default:
      return false;
  }
}

/** One revision covers the shared drops and both private loadouts. */
export class RoomLoot {
  private revision = 0;
  private players: [Loot, Loot];

  constructor() {
    const host = new Loot();
    this.players = [host, host.forPlayer(new Loot())];
  }

  serialize(): string {
    const [host, { packs, equipped, stash, skills }] = this.players;
    return JSON.stringify({
      revision: this.revision,
      world: host.serialize(),
      guest: { packs, equipped, stash, skills },
    });
  }

  static restore(data: string): RoomLoot {
    const { revision, world, guest } = JSON.parse(data);
    if (!Number.isSafeInteger(revision) || revision < 0 || typeof world !== 'string' || !guest)
      throw new Error('Invalid room inventory');
    const host = Loot.restore(world, guest);
    if (!host) throw new Error('Invalid world or loadout');
    const room = new RoomLoot();
    room.players = [host, host.forPlayer(guest)];
    room.revision = revision;
    return room;
  }

  snapshot(seat: Seat) {
    return {
      revision: this.revision,
      inventory: this.players[seat].serialize(this.players[1 - seat]),
    };
  }

  get currentRevision() {
    return this.revision;
  }

  forTrade(seat: Seat): Loot {
    return this.players[seat];
  }

  tradeChanged() {
    this.revision++;
  }

  stats(seat: Seat, hero: number) {
    return this.players[seat].stats(hero);
  }

  // Called once per confirmed defeat. A client cannot submit this action.
  drop(source: number, tile: Tile) {
    this.players[0].drop(source, Math.random, tile);
    this.revision++;
  }

  apply(
    seat: Seat,
    player: PlayerView,
    revision: number,
    action: unknown,
  ): 'ok' | 'invalid' | 'conflict' {
    if (!Number.isSafeInteger(revision) || revision < 0 || !action || typeof action !== 'object')
      return 'invalid';
    if (revision !== this.revision) return 'conflict';
    const loot = this.players[seat];
    if (!allowed(loot, player, action as Action) || !applyAction(loot, action)) return 'invalid';
    this.revision++;
    return 'ok';
  }
}
