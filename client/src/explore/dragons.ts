import { distance, hasSight, routeTo, type Tile, type Walkable } from './motion';
import { DragonAggro, DRAGON_LEASH } from './dragon-aggro';
import type { Affinities } from './affinities';

export type DragonEvent =
  | { type: 'breath' | 'burn'; source: number; tiles: Tile[] }
  | { type: 'damage'; source: number; damage: number; absorbed: number; victim?: number }
  | { type: 'melee'; source: number; victim?: number }
  | { type: 'respawn'; source: number }
  | { type: 'defeat'; source: number; tile: Tile };

export type DragonMode = 'patrol' | 'chase' | 'return' | 'dead';
type Target = { tile: Tile; hp: number; maxHp: number; respawnMs: number };
type DamageResult = { damage: number; absorbed: number };
export type DragonPlayer = {
  id: number;
  tile: Tile;
  reserved: Tile | null;
  hurt: (damage: number) => DamageResult;
};
type Combatant = DragonPlayer & { solo?: true };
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
  aggro: DragonAggro;
  readyAt: number;
  breath?: { at: number; duration: number; tiles: Tile[] };
};

const RANGE = 7;
export { DRAGON_LEASH };
const BURN_INTERVAL = 600;
const BURN_DURATION = 2800;
const THINK_MS = 50;
const flameScales: Affinities = { ice: 'weak', fire: 'resistant' };
export const dragonStats = [
  {
    affinities: flameScales,
    reviewMs: 2000,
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
    reviewMs: 1500,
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
    aggro: new DragonAggro(home, dragonStats[index].reviewMs),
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
    return actor.aggro.focus !== undefined ? actor.aggro.lastSeen : undefined;
  }

  focus(index: number) {
    return this.actors[index].aggro.focus;
  }

  forgetPlayer(id: number) {
    for (const dragon of this.actors) dragon.aggro.forget(id);
  }

  inTerritory(index: number, tile: Tile) {
    return this.actors[index]?.aggro.inTerritory(tile) ?? false;
  }

  hit(source: number, attacker: number, amount: number, now: number, provoke: boolean) {
    this.actors[source].aggro.hit(attacker, amount, now, provoke);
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
    dragon.aggro.reset();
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
        d.aggro.reset();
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
      distance(d.home, { x, y }) <= DRAGON_LEASH &&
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
      mode === 'chase'
        ? d.aggro.lastSeen
        : mode === 'return'
          ? home
          : { x: home.x + dx, y: home.y + dy };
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

  private strike(source: number, player: Combatant, raw: number, melee = false) {
    const target = player.solo ? {} : { victim: player.id };
    if (melee) this.events.push({ type: 'melee', source, ...target });
    this.events.push({ type: 'damage', source, ...target, ...player.hurt(raw) });
  }

  private think(d: Dragon, source: number, now: number, players: readonly Combatant[]) {
    const { target, home } = d;
    const stats = dragonStats[source];
    const hero = d.aggro.choose(now, target.tile, players, this.open);
    const range = hero ? distance(target.tile, hero.tile) : Infinity;
    if (hero) {
      if (d.mode !== 'chase') {
        d.stepAt = now + 200;
        d.clawAt = now + 400;
      }
      d.mode = 'chase';
    } else if (d.mode === 'chase' && d.aggro.focus === undefined) {
      d.mode = 'return';
      d.stepAt = now;
    }
    if (now < d.frozenUntil) return;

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
        (x, y) => distance(home, { x, y }) <= DRAGON_LEASH && this.open(x, y),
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

  update(now: number, hero: Tile, reserved: Tile | null, id = 0) {
    this.step(now, [{ id, solo: true, tile: hero, reserved, hurt: this.hurt }]);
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
