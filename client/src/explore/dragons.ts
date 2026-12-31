import type { Tile } from './motion';

export type DragonEvent =
  | { type: 'breath'; source: number; tiles: Tile[] }
  | { type: 'burn'; source: number; tiles: Tile[] }
  | { type: 'damage'; source: number; damage: number; absorbed: number }
  | { type: 'defeat'; source: number };

type DamageResult = { damage: number; absorbed: number };
type Warning = { source: number; tiles: Tile[]; remaining: number; duration: number };
type Fire = { tile: Tile; remaining: number };
type Dragon = {
  target: { tile: Tile; hp: number };
  readyAt: number;
  breath?: { at: number; duration: number; tiles: Tile[] };
};

const RANGE = 7;
const BURN_INTERVAL = 600;
const BURN_DURATION = 2800;
const attacks = [
  { warning: 950, rest: 2250, damage: 24, spread: 0.38 },
  { warning: 1200, rest: 3050, damage: 38, spread: 0.52 },
];

function inRange(origin: Tile, aim: Tile) {
  return Math.max(Math.abs(origin.x - aim.x), Math.abs(origin.y - aim.y)) <= RANGE;
}

// Lock the cone when the wind-up starts. The warning, impact and burning ground all
// use exactly the same cells, even if the hero changes direction during the cast.
function cone(origin: Tile, aim: Tile, spread: number): Tile[] {
  const dx = aim.x - origin.x;
  const dy = aim.y - origin.y;
  const tiles: Tile[] = [];
  for (let x = -RANGE; x <= RANGE; x++) {
    for (let y = -RANGE; y <= RANGE; y++) {
      const forward = x * dx + y * dy;
      const sideways = Math.abs(x * dy - y * dx);
      if (forward > 0 && sideways <= spread * forward)
        tiles.push({ x: origin.x + x, y: origin.y + y });
    }
  }
  return tiles.sort((a, b) => (a.x - b.x) * dx + (a.y - b.y) * dy);
}

function contains(tiles: Tile[], hero: Tile) {
  return tiles.some(({ x, y }) => hero.x === x && hero.y === y);
}

/** Cave deadlines are measured in active time on this floor only. */
export class Dragons {
  private readonly actors: Dragon[];
  private events: DragonEvent[] = [];
  // Only Magno leaves fire. It expires before his next breath.
  private fire?: { source: number; tiles: Tile[]; tick: number; until: number };

  constructor(
    targets: { tile: Tile; hp: number }[],
    private readonly hurt: (damage: number) => DamageResult,
  ) {
    this.actors = targets.map((target) => ({ target, readyAt: 0 }));
  }

  breaths(now: number): readonly Warning[] {
    return this.actors.flatMap(({ breath }, source) =>
      breath
        ? [{ source, tiles: breath.tiles, remaining: breath.at - now, duration: breath.duration }]
        : [],
    );
  }

  fires(now: number): readonly Fire[] {
    const fire = this.fire;
    return fire ? fire.tiles.map((tile) => ({ tile, remaining: fire.until - now })) : [];
  }

  drain(): DragonEvent[] {
    const pending = this.events;
    this.events = [];
    return pending;
  }

  freeze(source: number, now: number, ms: number) {
    const dragon = this.actors[source];
    if (dragon.breath) {
      dragon.breath.at += ms;
      dragon.breath.duration += ms;
    } else dragon.readyAt = Math.max(dragon.readyAt, now) + ms;
  }

  defeat(source: number) {
    this.actors[source].breath = undefined;
    this.events.push({ type: 'defeat', source });
  }

  reset(source: number) {
    this.actors[source].readyAt = 0;
    this.actors[source].breath = undefined;
    if (this.fire?.source === source) this.fire = undefined;
  }

  next(now: number, hero: Tile): number {
    let at = this.fire ? Math.min(this.fire.tick, this.fire.until) : Infinity;
    for (const { target, breath, readyAt } of this.actors) {
      if (!target.hp) continue;
      if (breath) at = Math.min(at, breath.at);
      else if (inRange(target.tile, hero)) at = Math.min(at, readyAt);
    }
    return Math.max(now, at);
  }

  update(now: number, hero: Tile) {
    const fire = this.fire;
    if (fire && now >= fire.until) this.fire = undefined;
    else if (fire && now >= fire.tick) {
      fire.tick += BURN_INTERVAL;
      if (contains(fire.tiles, hero)) {
        this.events.push({ type: 'burn', source: fire.source, tiles: [hero] });
        this.events.push({ type: 'damage', source: fire.source, ...this.hurt(8) });
      }
    }
    this.actors.forEach((dragon, source) => {
      const { target, breath, readyAt } = dragon;
      if (!target.hp) return;
      const { warning, rest, damage, spread } = attacks[source];
      if (!breath) {
        if (now < readyAt || !inRange(target.tile, hero)) return;
        const tiles = cone(target.tile, hero, spread);
        dragon.breath = { at: now + warning, duration: warning, tiles };
      } else if (now >= breath.at) {
        const { tiles } = breath;
        dragon.breath = undefined;
        dragon.readyAt = now + rest;
        this.events.push({ type: 'breath', source, tiles });
        if (contains(tiles, hero))
          this.events.push({ type: 'damage', source, ...this.hurt(damage) });
        if (source === 1)
          this.fire = { source, tiles, tick: now + BURN_INTERVAL, until: now + BURN_DURATION };
      }
    });
  }
}
