import { routeTo, type Tile } from './motion';
import type { Affinities } from './affinities';

export type DragonEvent =
  | { type: 'breath' | 'burn'; source: number; tiles: Tile[] }
  | { type: 'damage'; source: number; damage: number; absorbed: number; victim?: number }
  | { type: 'melee'; source: number; victim?: number }
  | { type: 'respawn'; source: number }
  | { type: 'defeat'; source: number; tile: Tile };

export type Walkable = (x: number, y: number) => boolean;
export type DragonMode = 'patrol' | 'chase' | 'return' | 'dead';
type Target = { tile: Tile; hp: number; maxHp: number; respawnMs: number };
type DamageResult = { damage: number; absorbed: number };
type Combatant = {
  id?: number;
  tile: Tile;
  reserved: Tile | null;
  hurt: (damage: number) => DamageResult;
};
export type DragonPlayer = Combatant & { id: number };
type Warning = { source: number; tiles: Tile[]; remaining: number; duration: number };
type Fire = { tile: Tile; remaining: number };
type Dragon = {
  target: Target;
  home: Tile;
  mode: DragonMode;
  waypoint: number;
  stepAt: number;
  clawAt: number;
  wakeAt: number;
  frozenUntil: number;
  focus?: number;
  lastSeen: Tile;
  trackUntil: number;
  readyAt: number;
  breath?: { at: number; duration: number; tiles: Tile[] };
};

const RANGE = 7;
const SIGHT = 8;
const LEASH = 10;
const BURN_INTERVAL = 600;
const BURN_DURATION = 2800;
const THINK_MS = 50;
const flameScales: Affinities = { ice: 'weak', fire: 'resistant' };
export const dragonStats = [
  {
    affinities: flameScales,
    warning: 950,
    rest: 2250,
    damage: 24,
    spread: 0.38,
    claw: 14,
    swing: 1550,
    step: 400,
    respawn: 20000,
  },
  {
    affinities: flameScales,
    warning: 1200,
    rest: 3050,
    damage: 38,
    spread: 0.52,
    claw: 23,
    swing: 1300,
    step: 350,
    respawn: 30000,
  },
];

const distance = (a: Tile, b: Tile) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

// Follow the ray through cell boundaries. A diagonal gap between two rocks is
// closed to sight and contact attacks, just as it is to walking.
export function hasSight(from: Tile, to: Tile, open: Walkable): boolean {
  const dx = Math.abs(to.x - from.x),
    dy = Math.abs(to.y - from.y);
  const sx = Math.sign(to.x - from.x),
    sy = Math.sign(to.y - from.y);
  let x = from.x,
    y = from.y;
  for (let i = 0, j = 0; i < dx || j < dy; ) {
    const crossing = (2 * i + 1) * dy - (2 * j + 1) * dx;
    if (crossing === 0 && (!open(x + sx, y) || !open(x, y + sy))) return false;
    if (crossing <= 0) {
      x += sx;
      i++;
    }
    if (crossing >= 0) {
      y += sy;
      j++;
    }
    if (!open(x, y)) return false;
  }
  return true;
}

function cone(origin: Tile, aim: Tile, spread: number, open: Walkable): Tile[] {
  const dx = aim.x - origin.x;
  const dy = aim.y - origin.y;
  const tiles: Tile[] = [];
  for (let x = -RANGE; x <= RANGE; x++) {
    for (let y = -RANGE; y <= RANGE; y++) {
      const forward = x * dx + y * dy;
      const sideways = Math.abs(x * dy - y * dx);
      const cell = { x: origin.x + x, y: origin.y + y };
      if (forward > 0 && sideways <= spread * forward && hasSight(origin, cell, open))
        tiles.push(cell);
    }
  }
  return tiles.sort((a, b) => (a.x - b.x) * dx + (a.y - b.y) * dy);
}

function contains(tiles: readonly Tile[], hero: Tile) {
  return tiles.some(({ x, y }) => hero.x === x && hero.y === y);
}

function occupied(players: readonly Combatant[], x: number, y: number) {
  return players.some(
    ({ tile, reserved }) =>
      (tile.x === x && tile.y === y) || (reserved?.x === x && reserved.y === y),
  );
}

// Offsets from the Tiled markers. The two routes have different rhythms.
const routes = [
  [
    [2, 1],
    [1, 3],
    [-2, 2],
    [-1, -1],
    [2, -1],
    [0, 0],
  ],
  [
    [-2, -1],
    [-3, 2],
    [0, 3],
    [2, 1],
    [1, -2],
    [0, 0],
  ],
];

function resident(target: Target, home: Tile, index: number, now: number): Dragon {
  return {
    target,
    home,
    mode: 'patrol',
    waypoint: 0,
    stepAt: now + 650 + index * 350,
    readyAt: now,
    clawAt: now + 500,
    frozenUntil: 0,
    wakeAt: Infinity,
    lastSeen: home,
    trackUntil: 0,
  };
}

export class Dragons {
  private readonly actors: Dragon[];
  private events: DragonEvent[] = [];
  private thinkAt = 0;
  private fire?: { source: number; tiles: Tile[]; tick: number; until: number };

  constructor(
    targets: Target[],
    private readonly hurt: (damage: number) => DamageResult,
    private readonly open: Walkable,
  ) {
    this.actors = targets.map((t, i) => resident(t, { ...t.tile }, i, 0));
  }

  mode(index: number) {
    return this.actors[index].mode;
  }

  pursuit(index: number) {
    const actor = this.actors[index];
    return actor.mode === 'chase' ? actor.lastSeen : undefined;
  }

  frozen(index: number, now: number) {
    return this.actors[index].frozenUntil > now;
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
    dragon.frozenUntil = Math.max(dragon.frozenUntil, now) + ms;
    if (dragon.breath) {
      dragon.breath.at += ms;
      dragon.breath.duration += ms;
    } else dragon.readyAt = Math.max(dragon.readyAt, now) + ms;
  }

  defeat(source: number, now: number) {
    const { tile } = this.actors[source].target;
    this.sleep(source, now, dragonStats[source].respawn);
    this.events.push({ type: 'defeat', source, tile: { ...tile } });
  }

  sleep(source: number, now: number, remaining: number) {
    const dragon = this.actors[source];
    dragon.breath = undefined;
    dragon.mode = 'dead';
    dragon.wakeAt = now + remaining;
    dragon.target.respawnMs = remaining;
    dragon.target.hp = 0;
  }

  // Respawns keep advancing upstairs, without applying cave damage to town.
  away(now: number, ms: number) {
    if (ms <= 0) return;
    this.fire = undefined;
    for (const [source, d] of this.actors.entries()) {
      if (d.mode === 'dead') {
        d.wakeAt = Math.max(now, d.wakeAt - ms);
        d.target.respawnMs = d.wakeAt - now;
        if (d.wakeAt === now) this.spawn(d, source, now, []);
      } else {
        d.mode = 'return';
        d.breath = undefined;
        d.frozenUntil = 0;
        d.stepAt = now;
      }
    }
  }

  next(now: number): number {
    const fire = this.fire ? Math.min(this.fire.tick, this.fire.until) : Infinity;
    return Math.max(now, Math.min(this.thinkAt, fire, ...this.actors.map((d) => d.wakeAt)));
  }

  private canEnter(d: Dragon, x: number, y: number) {
    return (
      distance(d.home, { x, y }) <= LEASH &&
      this.open(x, y) &&
      !this.actors.some(
        (other) =>
          other !== d && other.target.hp && other.target.tile.x === x && other.target.tile.y === y,
      )
    );
  }

  private spawn(d: Dragon, source: number, now: number, players: readonly Combatant[]) {
    const { home, target } = d;
    // A player can be standing on the old spawn. Find the nearest clear spot.
    for (let r = 0; r <= 3; r++) {
      for (let dx = -r; dx <= r; dx++)
        for (let dy = -r; dy <= r; dy++) {
          const tile = { x: home.x + dx, y: home.y + dy };
          if (distance(tile, home) !== r || occupied(players, tile.x, tile.y)) continue;
          if (!this.canEnter(d, tile.x, tile.y)) continue;
          target.hp = target.maxHp;
          target.tile = tile;
          target.respawnMs = 0;
          this.actors[source] = resident(target, home, source, now);
          this.events.push({ type: 'respawn', source });
          return;
        }
    }
    d.wakeAt = now + 500;
  }

  private move(d: Dragon, source: number, now: number, players: readonly Combatant[]) {
    if (now < d.stepAt) return;
    const { home, target, mode } = d;
    const route = routes[source];
    const [dx, dy] = route[d.waypoint];
    const goal =
      mode === 'chase' ? d.lastSeen : mode === 'return' ? home : { x: home.x + dx, y: home.y + dy };
    // Plan up to the pursued player's tile but never step onto it.
    const path = routeTo(
      target.tile,
      goal,
      (x, y) =>
        this.canEnter(d, x, y) && ((x === goal.x && y === goal.y) || !occupied(players, x, y)),
    );
    const step = path?.pop();
    if (!step) {
      if (mode === 'patrol') d.waypoint = (d.waypoint + 1) % route.length;
      else if (mode === 'return') d.mode = 'patrol';
      d.stepAt = now + (mode === 'chase' ? 100 : 550);
      return;
    }
    if (occupied(players, step.x, step.y)) {
      d.stepAt = now + 100;
      return;
    }
    const diagonal = target.tile.x !== step.x && target.tile.y !== step.y;
    const pace = mode === 'patrol' ? 650 + source * 100 : dragonStats[source].step;
    target.tile = step;
    d.stepAt = now + pace + (diagonal ? 150 : 0);
    d.clawAt = Math.max(d.clawAt, now + 300);
  }

  private acquire(d: Dragon, players: readonly Combatant[]) {
    // Stay focused on the tank even if a healer briefly steps closer.
    let nearest: Combatant | undefined;
    let best = Infinity;
    for (const player of players) {
      const locked = d.mode === 'chase' && d.focus === player.id;
      const range = distance(d.target.tile, player.tile);
      if (
        range > (locked ? LEASH : SIGHT) ||
        distance(d.home, player.tile) > LEASH ||
        !hasSight(d.target.tile, player.tile, this.open)
      )
        continue;
      if (locked) return player;
      if (range < best) {
        best = range;
        nearest = player;
      }
    }
    return nearest;
  }

  private strike(source: number, player: Combatant, raw: number, melee = false) {
    const target = player.id === undefined ? {} : { victim: player.id };
    if (melee) this.events.push({ type: 'melee', source, ...target });
    this.events.push({ type: 'damage', source, ...target, ...player.hurt(raw) });
  }

  private think(d: Dragon, source: number, now: number, players: readonly Combatant[]) {
    const { target, home } = d;
    if (now < d.frozenUntil) return;
    const stats = dragonStats[source];
    const hero = this.acquire(d, players);
    const range = hero ? distance(target.tile, hero.tile) : Infinity;
    if (hero) {
      if (d.mode !== 'chase') {
        d.stepAt = now + 200;
        d.clawAt = now + 400;
      }
      d.mode = 'chase';
      d.focus = hero.id;
      d.lastSeen = { ...hero.tile };
      d.trackUntil = now + 2400;
    } else if (
      d.mode === 'chase' &&
      (now >= d.trackUntil ||
        !players.some((p) => p.id === d.focus && distance(home, p.tile) <= LEASH))
    ) {
      d.mode = 'return';
      d.stepAt = now;
    }

    // The monster plants its feet to cast. The locked cone stays dodgeable.
    if (d.breath) {
      if (now < d.breath.at) return;
      const { tiles } = d.breath;
      d.breath = undefined;
      d.readyAt = now + stats.rest;
      d.stepAt = now + 250;
      d.clawAt = Math.max(d.clawAt, now + 600);
      this.events.push({ type: 'breath', source, tiles });
      for (const player of players) {
        if (contains(tiles, player.tile)) this.strike(source, player, stats.damage);
      }
      if (source === 1)
        this.fire = { source, tiles, tick: now + BURN_INTERVAL, until: now + BURN_DURATION };
      return;
    }
    if (hero && range > 0 && range <= RANGE && now >= d.readyAt) {
      // Flames stop at solid terrain and never reach the safe stair landing.
      const tiles = cone(
        target.tile,
        hero.tile,
        stats.spread,
        (x, y) => distance(home, { x, y }) <= LEASH && this.open(x, y),
      );
      d.breath = { at: now + stats.warning, duration: stats.warning, tiles };
      return;
    }
    if (hero && range <= 1) {
      if (range === 1 && now >= d.clawAt) {
        d.clawAt = now + stats.swing;
        this.strike(source, hero, stats.claw, true);
      }
      return;
    }
    this.move(d, source, now, players);
  }

  update(now: number, hero: Tile, reserved: Tile | null) {
    this.step(now, [{ tile: hero, reserved, hurt: this.hurt }]);
  }

  updateParty(now: number, players: readonly DragonPlayer[]) {
    this.step(now, players);
  }

  private step(now: number, players: readonly Combatant[]) {
    const fire = this.fire;
    if (fire && now >= fire.until) this.fire = undefined;
    else if (fire && now >= fire.tick) {
      fire.tick += BURN_INTERVAL;
      const burning = players.filter((player) => contains(fire.tiles, player.tile));
      if (burning.length) {
        this.events.push({ type: 'burn', source: fire.source, tiles: burning.map((p) => p.tile) });
        for (const player of burning) this.strike(fire.source, player, 8);
      }
    }
    const think = now >= this.thinkAt;
    if (think) this.thinkAt = now + THINK_MS;
    this.actors.forEach((d, source) => {
      if (!d.target.hp) {
        d.target.respawnMs = Math.max(0, d.wakeAt - now);
        if (now >= d.wakeAt) this.spawn(d, source, now, players);
      } else if (think) this.think(d, source, now, players);
    });
  }
}
