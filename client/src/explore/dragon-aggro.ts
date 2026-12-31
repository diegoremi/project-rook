import { distance, hasSight, type Tile, type Walkable } from './motion';

export const DRAGON_LEASH = 10;
const TAUNT_MS = 2500;
const SIGHT = 8;
const MEMORY_MS = 2400;
// One tile of advantage is worth 12 damage. The current target wins close calls.
const DAMAGE_PER_TILE = 12;

/** One dragon's attention. Only confirmed hits in the current decision window count. */
export class DragonAggro {
  focus?: number;
  lastSeen: Tile;
  private forgetAt = 0;
  private reviewAt = 0;
  private damage = new Map<number, number>();
  private taunt?: { id: number; until: number };

  constructor(
    private readonly home: Tile,
    private readonly interval: number,
  ) {
    this.lastSeen = home;
  }

  inTerritory(tile: Tile) {
    return distance(this.home, tile) <= DRAGON_LEASH;
  }

  hit(id: number, amount: number, now: number, provoke: boolean) {
    if (amount <= 0) return;
    if (provoke) {
      this.damage.clear();
      this.taunt = { id, until: now + TAUNT_MS };
      return;
    }
    this.damage.set(id, (this.damage.get(id) ?? 0) + amount);
  }

  forget(id: number) {
    this.damage.delete(id);
    if (this.taunt?.id === id) this.taunt = undefined;
    if (this.focus === id) this.focus = undefined;
  }

  reset() {
    this.focus = undefined;
    this.taunt = undefined;
    this.damage.clear();
    this.lastSeen = this.home;
    this.forgetAt = this.reviewAt = 0;
  }

  choose<T extends { id: number; tile: Tile }>(
    now: number,
    from: Tile,
    players: readonly T[],
    open: Walkable,
  ): T | undefined {
    let current: T | undefined;
    let nearest: T | undefined;
    let challenger: T | undefined;
    let provoker: T | undefined;
    let tracking = false;
    let closest = Infinity;
    let best = -Infinity;
    const review = now >= this.reviewAt;
    for (const player of players) {
      const { id, tile } = player;
      const locked = this.focus === id;
      const range = distance(from, tile);
      const inside = this.inTerritory(tile);
      if (locked && inside) tracking = true;
      if (!inside || range > (locked ? DRAGON_LEASH : SIGHT) || !hasSight(from, tile, open)) {
        this.damage.delete(id);
        continue;
      }
      if (locked) current = player;
      if (this.taunt?.id === id && now < this.taunt.until) provoker = player;
      if (range < closest) {
        closest = range;
        nearest = player;
      }
      if (review) {
        const score =
          (this.damage.get(id) ?? 0) - range * DAMAGE_PER_TILE + (locked ? DAMAGE_PER_TILE : 0);
        if (score > best || (locked && score === best)) {
          best = score;
          challenger = player;
        }
      }
    }

    // Breaking sight ends a taunt. Never chase an invisible player's live position.
    if (!provoker) this.taunt = undefined;
    const target = provoker ?? (current && review ? challenger : current) ?? nearest;
    if (!target) {
      if (tracking && now < this.forgetAt) return;
      if (this.focus !== undefined || this.damage.size) this.reset();
      return;
    }
    if (review || target.id !== this.focus) {
      this.damage.clear();
      this.reviewAt = now + this.interval;
    }
    if (this.taunt) this.reviewAt = this.taunt.until;
    this.focus = target.id;
    this.lastSeen = target.tile;
    this.forgetAt = now + MEMORY_MS;
    return target;
  }
}
