import { Encounter } from './encounter';
import type { GearStats } from './equipment';
import { cavern, lairs, practice, surface } from './havenreach';
import { Motion, type Tile } from './motion';
import {
  ALLY,
  Training,
  type BattleView,
  type DragonEvent,
  type Hero,
  type TrainingEvent,
} from './training';

export type Command =
  | { type: 'steer'; x: number; y: number }
  | { type: 'go'; tile: Tile }
  | { type: 'select'; index: number; gear: GearStats }
  | { type: 'gear'; gear: GearStats }
  | { type: 'cast'; slot: number; target?: number }
  | { type: 'focus'; target: number }
  | { type: 'auto'; target?: number }
  | { type: 'follow' | 'stop' | 'stairs' };

export interface PlayerView {
  id: number;
  selected: number;
  below: boolean;
  hero: Hero;
  tile: Tile;
  position: Tile;
  facing: Tile;
  progress: number;
}
export interface Frame {
  me: PlayerView;
  peer?: PlayerView;
  goal: Tile | null;
  reserved: Tile | null;
  following: boolean;
  auto: boolean;
  target: number;
  recipient: number;
  battle: BattleView;
  events: TrainingEvent[];
  other: TrainingEvent[];
  dragons: DragonEvent[];
  notice: string | null;
  drops: { source: number; tile: Tile; remaining: number }[];
}

const gap = (a: Tile, b: Tile) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
function makeFloor(below: boolean) {
  const world = below ? cavern : surface;
  const open = (x: number, y: number) => world.terrain.canStandAt(x, y);
  const targets = below ? lairs : practice.map((p) => p.tile);
  const battle = new Training(targets, below ? 'cave' : 'surface', undefined, open);
  return { battle, world, open, below };
}
type Level = ReturnType<typeof makeFloor>;

function enter(level: Level, previous?: Training) {
  const { battle, world, open, below } = level;
  const motion = new Motion(
    world.spawn,
    (x, y) =>
      open(x, y) &&
      (!below || !battle.targets.some((t) => t.hp && t.tile.x === x && t.tile.y === y)),
  );
  const encounter = new Encounter(motion, [], battle.floor, previous, open, battle);
  motion.setSpeed(encounter.battle.gear.speed);
  return { motion, encounter, level };
}

class Seat {
  active: ReturnType<typeof enter>;
  following = false;
  auto = -1;
  notice: string | null = null;
  constructor(
    readonly id: number,
    level: Level,
    selected: number,
  ) {
    this.active = enter(level);
    this.encounter.select(selected);
  }
  get encounter() {
    return this.active.encounter;
  }
  get motion() {
    return this.active.motion;
  }
  get level() {
    return this.active.level;
  }
  get battle() {
    return this.encounter.battle;
  }
  stop() {
    this.following = false;
    this.auto = -1;
    this.motion.stop();
    this.encounter.cancel();
  }
  view(): PlayerView {
    const { motion, battle } = this;
    return {
      id: this.id,
      selected: battle.selected,
      below: this.level.below,
      hero: battle.hero,
      tile: motion.tile,
      position: motion.position,
      facing: motion.facing,
      progress: motion.progress,
    };
  }
}

// A single worker owns both floors. Ports have independent inputs, never authority
// over damage, targets, cooldowns, the result of a hit, or monster state.
export class DuoWorld {
  private town = makeFloor(false);
  private caves = makeFloor(true);
  private seats = new Map<number, Seat>();
  private nextId = 1;

  constructor(respawns: readonly number[] = []) {
    respawns.forEach((ms, i) => this.caves.battle.restoreRespawn(i, ms));
  }

  join() {
    if (this.seats.size >= 2) return null;
    const id = this.nextId++;
    const first = this.seats.values().next().value;
    const seat = new Seat(id, this.town, first && first.battle.selected !== 1 ? 1 : 0);
    this.seats.set(id, seat);
    this.link();
    return id;
  }

  leave(id: number) {
    if (!this.seats.delete(id)) return;
    for (const s of this.seats.values()) {
      if (s.following || s.auto >= 0) s.stop();
      s.notice = 'Tu compañero salió del dúo';
    }
    this.link();
  }

  player(id: number) {
    return this.seats.get(id)?.view();
  }

  private peer(s: Seat) {
    return Array.from(this.seats.values()).find((other) => other !== s);
  }

  private link() {
    for (const s of this.seats.values()) {
      const other = this.peer(s);
      const ally = other?.level === s.level ? other.view() : undefined;
      const old = s.battle.ally;
      s.battle.ally = ally;
      if (!ally && s.encounter.supportTarget === ALLY) s.encounter.focusSupport(-1);
      if (ally && !old && s.following && s.battle.selected === 1) s.encounter.focusSupport(ALLY);
    }
  }

  command(id: number, input: Command) {
    const s = this.seats.get(id);
    if (!s) return;
    const { motion, encounter, battle, level } = s;
    const peer = this.peer(s);
    switch (input.type) {
      case 'stop':
        s.stop();
        break;
      case 'steer':
        if (input.x || input.y) {
          s.following = false;
          s.auto = -1;
          encounter.cancel();
        }
        motion.steer(input.x, input.y);
        break;
      case 'stairs':
      case 'go': {
        s.stop();
        const tile = input.type === 'go' ? input.tile : level.world.stair;
        if (!motion.goTo(tile.x, tile.y)) s.notice = 'No hay camino hasta el destino';
        break;
      }
      case 'select':
        s.stop();
        encounter.select(input.index);
        battle.setGear(input.gear);
        motion.setSpeed(input.gear.speed);
        this.link();
        break;
      case 'gear':
        battle.setGear(input.gear);
        motion.setSpeed(input.gear.speed);
        break;
      case 'focus':
        encounter.focusSupport(input.target);
        break;
      case 'follow':
        if (!peer) break;
        if (s.following) {
          s.stop();
          break;
        }
        if (peer.following) peer.stop();
        s.stop();
        s.following = true;
        if (battle.selected === 1 && battle.ally) encounter.focusSupport(ALLY);
        break;
      case 'auto': {
        if (!level.below || !peer) break;
        if (input.target === undefined && s.auto >= 0) {
          s.stop();
          break;
        }
        const target = input.target ?? encounter.target;
        if (!battle.targets[target]?.hp) {
          s.notice = 'El dragón ya ha caído';
          break;
        }
        s.stop();
        s.auto = target;
        encounter.target = target;
        break;
      }
      case 'cast': {
        const skill = battle.skills[input.slot];
        if (!skill) break;
        if (skill.targeting === 'attack') {
          s.following = false;
          if (input.target !== undefined && input.target !== s.auto) s.auto = -1;
        }
        s.notice = encounter.request(input.slot, input.target);
        break;
      }
    }
  }

  private follow(s: Seat, leader: Seat) {
    const { motion, level } = s;
    const destination = leader.level === level ? leader.motion.tile : level.world.stair;
    if (leader.level !== level) {
      if (!motion.target || gap(motion.target, destination) > 0)
        motion.goTo(destination.x, destination.y);
      return;
    }
    // Stop a few tiles short, with a clear line of sight for the healer.
    const ready = (p: Tile) => gap(p, destination) <= 3 && s.battle.hasSight(p, destination);
    if (ready(motion.nextTile ?? motion.tile)) {
      if (motion.target) motion.stop();
      motion.face(destination);
    } else if (!motion.target || !ready(motion.target)) motion.goTo(destination.x, destination.y);
  }

  private drive(s: Seat) {
    const { encounter, battle } = s;
    const error = encounter.approach();
    if (error) {
      s.notice = error;
      s.stop();
      return;
    }
    if (encounter.casting) return;
    if (s.auto >= 0) {
      if (!battle.targets[s.auto]?.hp) {
        s.stop();
        return;
      }
      if (battle.remaining(0) || battle.hero.mp < battle.skills[0].cost) return;
      const failure = encounter.request(0, s.auto);
      if (failure) {
        s.stop();
        s.notice = failure;
      }
    } else if (s.following) {
      const peer = this.peer(s);
      if (peer) this.follow(s, peer);
    }
  }

  tick(ms: number) {
    const all = [...this.seats.values()];
    for (const s of all) {
      s.motion.update(ms);
      if (!s.motion.target && !s.motion.moving && !gap(s.motion.tile, s.level.world.stair)) {
        s.auto = -1;
        s.active = enter(s.level.below ? this.town : this.caves, s.battle);
      }
    }
    this.link();
    for (const level of [this.town, this.caves]) {
      const players = all
        .filter((s) => s.level === level)
        .map((s) => ({
          id: s.id,
          battle: s.battle,
          tile: s.motion.tile,
          reserved: s.motion.nextTile,
        }));
      level.battle.updateParty(ms, players);
    }
    for (const s of all) this.drive(s);
    const events = new Map(all.map((s) => [s, s.battle.drain()]));
    const dragons = this.caves.battle.drainDragonEvents();
    const revives = this.town.battle.drain();
    const owner = all.find((s) => s.level.below);
    const frames = new Map<number, Frame>();
    for (const s of all) {
      const other = this.peer(s);
      const { motion, encounter, battle } = s;
      const frame: Frame = {
        me: s.view(),
        peer: other?.view(),
        goal: motion.target,
        reserved: motion.nextTile,
        following: s.following,
        auto: s.auto >= 0,
        target: encounter.target,
        recipient: encounter.supportTarget,
        battle: battle.snapshot(),
        events: [...events.get(s)!, ...(s.level.below ? [] : revives)],
        other: other?.level === s.level ? events.get(other)! : [],
        dragons: s.level.below ? dragons : [],
        notice: s.notice,
        drops:
          s === owner
            ? dragons.flatMap((e) =>
                e.type === 'defeat'
                  ? [
                      {
                        source: e.source,
                        tile: e.tile,
                        remaining: battle.targets[e.source].respawnMs,
                      },
                    ]
                  : [],
              )
            : [],
      };
      s.notice = null;
      frames.set(s.id, frame);
    }
    return frames;
  }
}
