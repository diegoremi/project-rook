import { TradeSession, type TradeResult } from './trade-session';
import { DuoWorld, type Command, type Frame } from './duo';
import type { GearStats } from './equipment';
import { ALLY } from './training';
import { RoomLoot } from './room-loot';
import { uuid, type Join, type RoomError, type Seat, type ServerMessage } from './room-protocol';

export interface RoomSave {
  version: 1;
  host: string;
  guest?: string;
  invite?: string;
  selected: [number, number];
  respawns: number[];
  loot: string;
}

type Welcome = Extract<ServerMessage, { type: 'welcome' }>;
type Result = 'ok' | 'invalid' | 'conflict';
const between = (n: number, min: number, max: number) =>
  Number.isSafeInteger(n) && n >= min && n <= max;
const target = (n: number) => n === ALLY || between(n, -1, 2);

// Rebuild commands from allowed fields. The only source of equipment bonuses is the room.
function command(raw: unknown, stats: (index: number) => GearStats): Command | undefined {
  if (!raw || typeof raw !== 'object') return;
  const input = raw as Command;
  switch (input.type) {
    case 'follow':
    case 'stop':
    case 'stairs':
      return { type: input.type };
    case 'steer':
      if (between(input.x, -1, 1) && between(input.y, -1, 1))
        return { type: 'steer', x: input.x, y: input.y };
      return;
    case 'go':
      if (Number.isSafeInteger(input.tile?.x) && Number.isSafeInteger(input.tile?.y))
        return { type: 'go', tile: { x: input.tile.x, y: input.tile.y } };
      return;
    case 'focus':
      if (target(input.target)) return { type: 'focus', target: input.target };
      return;
    case 'auto':
      if (input.target === undefined || between(input.target, 0, 1))
        return { type: 'auto', target: input.target };
      return;
    case 'cast':
      if (between(input.slot, 0, 3) && (input.target === undefined || target(input.target)))
        return { type: 'cast', slot: input.slot, target: input.target };
      return;
    case 'select':
      if (between(input.index, 0, 3))
        return { type: 'select', index: input.index, gear: stats(input.index) };
  }
}

// Session ownership survives an empty room. Simulation IDs are transient and
// never accepted in client input. Keep the last confirmed save across restarts.
export class RoomSession {
  private readonly trades = new TradeSession();
  private readonly world: DuoWorld;
  private readonly ids = new Map<Seat, number>();
  private readonly loot: RoomLoot;
  private save?: RoomSave;

  constructor(
    previous: RoomSave | undefined,
    now: number,
    private readonly persist: (save: RoomSave) => void,
  ) {
    if (previous && previous.version !== 1) throw Error('Unknown room version');
    this.save = previous;
    this.loot = previous ? RoomLoot.restore(previous.loot) : new RoomLoot();
    this.world = new DuoWorld(previous?.respawns.map((at) => Math.max(0, at - now)));
  }

  join(request: Join): Welcome | RoomError {
    const { token, invite, create } = request;
    if (
      request.type !== 'join' ||
      request.version !== 1 ||
      !uuid(token) ||
      (invite !== undefined && (!uuid(invite) || invite === token)) ||
      (create !== undefined && typeof create !== 'boolean')
    )
      return 'invalid';
    let seat: Seat;
    if (!this.save) {
      if (!create || !invite) return 'expired';
      this.save = {
        version: 1,
        host: token,
        invite,
        selected: [0, 1],
        respawns: [0, 0],
        loot: this.loot.serialize(),
      };
      this.persist(this.save);
      seat = 0;
    } else if (token === this.save.host) seat = 0;
    else if (token === this.save.guest) seat = 1;
    else {
      if (this.save.guest) return 'full';
      if (create || !invite || invite !== this.save.invite) return 'invalid';
      this.save.guest = token;
      delete this.save.invite;
      this.persist(this.save);
      seat = 1;
    }
    const id = this.ids.get(seat) ?? this.world.join();
    if (id === null) return 'full';
    if (!this.ids.has(seat)) {
      this.ids.set(seat, id);
      const index = this.save.selected[seat];
      this.world.command(id, { type: 'select', index, gear: this.loot.stats(seat, index) });
    } else this.world.command(id, { type: 'stop' });
    this.syncMeals(seat, id);
    return {
      type: 'welcome',
      seat,
      ...(seat === 0 && this.save.invite ? { invite: this.save.invite } : {}),
      ...this.loot.snapshot(seat),
    };
  }

  leave(seat: Seat) {
    const id = this.ids.get(seat);
    if (id !== undefined) {
      this.trades.cancel(id);
      this.world.leave(id);
    }
    this.ids.delete(seat);
  }

  player(seat: Seat) {
    const id = this.ids.get(seat);
    return id === undefined ? undefined : this.world.player(id);
  }

  dragonDefeated(now: number) {
    return this.save?.respawns.some((at) => at > now) ?? false;
  }

  command(seat: Seat, raw: unknown) {
    const id = this.ids.get(seat);
    if (id === undefined || !this.save) return false;
    const input = command(raw, (index) => this.loot.stats(seat, index));
    if (!input) return false;
    this.world.command(id, input);
    if (input.type === 'select' && this.save.selected[seat] !== input.index) {
      this.save.selected[seat] = input.index;
      this.persist(this.save);
    }
    return true;
  }

  inventory(seat: Seat, revision: number, action: unknown): Result {
    const player = this.player(seat);
    if (!player || !this.save) return 'invalid';
    const result = this.loot.apply(seat, player, revision, action);
    if (result === 'ok') {
      this.save.loot = this.loot.serialize();
      this.persist(this.save);
      this.world.command(player.id, { type: 'gear', gear: this.loot.stats(seat, player.selected) });
    }
    return result;
  }

  private syncMeals(seat: Seat, id: number) {
    this.world.setMeals(
      id,
      this.loot.forTrade(seat).skills.map((skill) => skill.meal),
    );
  }

  cancelTrade(seat: Seat) {
    const id = this.ids.get(seat);
    return id !== undefined && this.trades.cancel(id);
  }

  tradeView(seat: Seat, now: number) {
    const id = this.ids.get(seat);
    if (id !== undefined) return this.trades.view(id, now);
  }

  trade(seat: Seat, revision: number, action: unknown, now: number): TradeResult {
    const actor = this.player(seat);
    if (!actor || !this.save || !action || typeof action !== 'object')
      return { changed: false, refresh: false, notice: 'Acción no disponible.' };
    // A retry after a commit cannot spend a second charge or ingredient.
    // Allow reeling or canceling while the other player changes inventory.
    const type = 'type' in action ? action.type : undefined;
    if (
      (type === 'craft' || type === 'eat' || type === 'start') &&
      revision !== this.loot.currentRevision
    )
      return {
        changed: false,
        refresh: false,
        notice: 'Cambió el inventario. Vuelve a intentarlo.',
      };
    const result = this.trades.act(this.loot.forTrade(seat), actor, action, now);
    if (result.changed) {
      this.loot.tradeChanged();
      this.save.loot = this.loot.serialize();
      this.persist(this.save);
      if (type === 'eat') this.syncMeals(seat, actor.id);
    }
    return result;
  }

  snapshot(seat: Seat) {
    return this.loot.snapshot(seat);
  }

  tick(elapsed: number, now: number) {
    const updates = this.world.tick(elapsed, now);
    let work: Map<Seat, TradeResult> | undefined;
    const frames = new Map<Seat, Frame>();
    let changed = false;
    for (const [seat, id] of this.ids) {
      const frame = updates.get(id)!;
      for (const { source, tile, remaining } of frame.drops) {
        this.loot.drop(source, tile);
        this.save!.respawns[source] = now + remaining;
        changed = true;
      }
      if (this.trades.hasJob(id)) {
        const damaged =
          frame.events.some((e) => e.type === 'counter' && e.damage > 0) ||
          frame.dragons.some((e) => e.type === 'damage' && e.victim === id && e.damage > 0);
        const result = this.trades.tick(this.loot.forTrade(seat), frame.me, now, damaged);
        if (result.changed) {
          this.loot.tradeChanged();
          changed = true;
        }
        if (result.refresh || result.notice || result.changed)
          (work ??= new Map()).set(seat, result);
      }
      // Never let a client generate a second copy of this kill.
      frame.drops.length = 0;
      frames.set(seat, frame);
    }
    if (changed && this.save) {
      this.save.loot = this.loot.serialize();
      this.persist(this.save);
    }
    return { frames, changed, work };
  }
}
