import type { Skills } from './trades';
import { Encounter } from './encounter';
import type { GearStats } from './equipment';
import { cavern, lairs, practice, surface } from './havenreach';
import { distance, Motion, type Tile } from './motion';
import {
  ALLY,
  Training,
  type BattleView,
  type DragonEvent,
  type Hero,
  type Participant,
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
  /** Latest command applied for this connection, never a world or player ID. */
  ack?: number;
  continuing?: boolean;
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
    previous ? world.landing : world.spawn,
    (x, y) =>
      open(x, y) &&
      (!below || !battle.targets.some((t) => t.hp && t.tile.x === x && t.tile.y === y)),
  );
  const encounter = new Encounter(motion, [], battle.floor, previous, open, battle);
  motion.setSpeed(encounter.battle.gear.speed);
  return { motion, encounter, level };
}

class Seat implements Participant {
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
  get tile() {
    return this.motion.tile;
  }
  get reserved() {
    return this.motion.nextTile;
  }
  get hero() {
    return this.battle.hero;
  }
  get selected() {
    return this.battle.selected;
  }
  stop() {
    this.following = false;
    this.auto = -1;
    this.motion.stop();
    this.encounter.cancel();
  }
  view(): PlayerView {
    const { motion } = this;
    return {
      id: this.id,
      selected: this.selected,
      below: this.level.below,
      hero: this.hero,
      tile: this.tile,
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
    this.caves.battle.forgetPlayer(id);
    for (const s of this.seats.values()) {
      if (s.following || s.auto >= 0) s.stop();
      s.notice = 'Tu compañero salió del dúo';
    }
    this.link();
  }

  player(id: number) {
    return this.seats.get(id)?.view();
  }

  setMeals(id: number, meals: readonly Skills['meal'][]) {
    this.seats.get(id)?.battle.setMeals(meals);
  }

  private peer(s: Seat) {
    for (const other of this.seats.values()) if (other !== s) return other;
  }

  // Live hero and tile getters keep support spells current between floor changes.
  private link() {
    for (const s of this.seats.values()) {
      const other = this.peer(s);
      const ally = other?.level === s.level ? other : undefined;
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
      case 'gear':
        if (input.type === 'select') {
          s.stop();
          encounter.select(input.index);
        }
        battle.setGear(input.gear);
        motion.setSpeed(input.gear.speed);
        break;
      case 'focus':
        encounter.focusSupport(input.target);
        break;
      case 'follow': {
        const peer = this.peer(s);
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
      }
      case 'auto': {
        if (!level.below || !this.peer(s)) break;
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
        const target =
          input.target ?? (skill.id === 'whirl' && level.below ? this.whirlTarget(s) : undefined);
        s.notice = encounter.request(input.slot, target);
        break;
      }
    }
  }

  // From the landing, help a teammate instead of pulling a second dragon.
  private whirlTarget(s: Seat) {
    if (s.auto >= 0 || s.encounter.casting) return s.encounter.target;
    const ally = this.peer(s);
    if (!ally || ally.level !== s.level) return;
    const { battle, tile } = s;
    if (battle.targets.some((_, i) => battle.inTerritory(i, tile))) return;
    const pursuer = battle.targets.findIndex((_, i) => battle.dragonFocus(i) === ally.id);
    return pursuer >= 0 ? pursuer : undefined;
  }

  private follow(s: Seat, leader: Seat) {
    const { motion, level } = s;
    const destination = leader.level === level ? leader.motion.tile : level.world.stair;
    if (leader.level !== level) {
      if (!motion.target || distance(motion.target, destination) > 0)
        motion.goTo(destination.x, destination.y);
      return;
    }
    // Stop a few tiles short, with a clear line of sight for the healer.
    const ready = (p: Tile) => distance(p, destination) <= 3 && s.battle.hasSight(p, destination);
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

  tick(ms: number, wallNow = Date.now()) {
    const town: Seat[] = [];
    const caves: Seat[] = [];
    let changedFloor = false;
    for (const s of this.seats.values()) {
      s.motion.update(ms);
      if (!s.motion.target && !s.motion.moving && !distance(s.tile, s.level.world.stair)) {
        s.auto = -1;
        s.battle.forgetPlayer(s.id);
        s.active = enter(s.level.below ? this.town : this.caves, s.battle);
        changedFloor = true;
      }
      (s.level.below ? caves : town).push(s);
    }
    if (changedFloor) this.link();
    // Empty floors still advance their respawn timers.
    this.town.battle.updateParty(ms, town, wallNow);
    this.caves.battle.updateParty(ms, caves, wallNow);
    for (const s of this.seats.values()) this.drive(s);
    const updates = new Map<Seat, { player: PlayerView; events: TrainingEvent[] }>();
    for (const s of this.seats.values()) {
      updates.set(s, { player: s.view(), events: s.battle.drain() });
    }
    const dragons = this.caves.battle.drainDragonEvents();
    const revives = this.town.battle.drain();
    const frames = new Map<number, Frame>();
    for (const [s, { player, events }] of updates) {
      const other = this.peer(s);
      const peer = other && updates.get(other);
      const { motion, encounter, battle } = s;
      const frame: Frame = {
        me: player,
        peer: peer?.player,
        goal: motion.target,
        reserved: s.reserved,
        continuing: motion.continuing || undefined,
        following: s.following,
        auto: s.auto >= 0,
        target: encounter.target,
        recipient: encounter.supportTarget,
        battle: battle.snapshot(other && frames.get(other.id)?.battle),
        events: !s.level.below && revives.length ? events.concat(revives) : events,
        other: peer?.player.below === s.level.below ? peer.events : [],
        dragons: s.level.below ? dragons : [],
        notice: s.notice,
        drops:
          s === caves[0] && dragons.length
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
