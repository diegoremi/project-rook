import { computeDamage } from '../game/combat/CombatSystem';
import { resolveHit, type Attack, type Affinities, type Affinity } from './affinities';
import { Dragons, dragonStats, hasSight, type Walkable, type DragonEvent } from './dragons';
import type { GearStats } from './equipment';
import type { Tile } from './motion';

export type { DragonEvent } from './dragons';
export type Floor = 'surface' | 'cave';

export type SkillId = Attack | 'mend' | 'heal' | 'ward' | 'mana';

export interface Skill {
  id: SkillId;
  name: string;
  description: string;
  cost: number;
  range: number;
  cooldown: number;
  radius: number;
}

export type TrainingEvent =
  | { type: 'cast'; id: SkillId; target: number; delay: number }
  | {
      type: 'hit';
      id: Attack;
      target: number;
      amount: number;
      affinity: Affinity;
      critical: boolean;
    }
  | { type: 'heal'; amount: number }
  | { type: 'counter'; damage: number; absorbed: number; target: number }
  | { type: 'revive'; target: number };

const skill = (
  id: SkillId,
  name: string,
  description: string,
  cost: number,
  range: number,
  cooldown: number,
  radius = 0,
): Skill => ({ id, name, description, cost, range, cooldown, radius });

export const kits: readonly (readonly Skill[])[] = [
  [
    skill('slash', 'Corte', 'Golpea con la espada a un objetivo cercano.', 0, 1, 650),
    skill('mend', 'Curar', 'Recupera hasta 35 puntos de vida.', 12, 0, 4500),
    skill('whirl', 'Torbellino', 'Golpea a todos los objetivos adyacentes.', 18, 1, 2600, 1),
  ],
  [
    skill('light', 'Luz sacra', 'Lanza un rayo de luz al objetivo.', 4, 5, 750),
    skill('heal', 'Sanación', 'Recupera hasta 60 puntos de vida.', 16, 0, 3500),
    skill('ward', 'Barrera', 'Absorbe hasta 32 de daño durante 7 s.', 20, 0, 8500),
  ],
  [
    skill('arcane', 'Arcano', 'Dispara un proyectil de energía arcana.', 5, 6, 700),
    skill('fire', 'Fuego', 'Lanza una bola de fuego de gran potencia.', 20, 5, 2400),
    skill('ice', 'Hielo', 'Congela al objetivo y retrasa su respuesta 2 s.', 16, 5, 3300),
    skill('mana', 'Escudo', 'Durante 7 s, cada punto de maná absorbe 1 de daño.', 12, 0, 8500),
  ],
  [
    skill('arrow', 'Disparo', 'Dispara una flecha al objetivo.', 0, 6, 700),
    skill(
      'rain',
      'Lluvia',
      'Lanza flechas sobre el objetivo y las casillas adyacentes.',
      18,
      6,
      3000,
      1,
    ),
  ],
];

interface Hero {
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  shield: 'ward' | 'mana' | null;
  shieldMs: number;
  absorb: number;
}

interface Target {
  tile: Tile;
  affinities: Affinities;
  hp: number;
  maxHp: number;
  respawnMs: number;
}

function adventurer(hp: number, mp: number) {
  const hero: Hero = { hp, maxHp: hp, mp, maxMp: mp, shield: null, shieldMs: 0, absorb: 0 };
  const gear: GearStats = { attack: 0, defense: 0, speed: 0 };
  return { hero, gear, readyAt: [] as number[], recoverAt: 0 };
}

function createParty() {
  return {
    active: 0,
    now: 0,
    members: [adventurer(160, 70), adventurer(115, 120), adventurer(100, 150), adventurer(125, 90)],
  };
}

function distance(a: Tile, b: Tile): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

function clearShield(hero: Hero): void {
  hero.shield = null;
  hero.shieldMs = 0;
  hero.absorb = 0;
}

function syncManaShield(hero: Hero): void {
  if (hero.shield !== 'mana') return;
  hero.absorb = hero.mp;
  if (!hero.mp) clearShield(hero);
}

interface Impact {
  id: Attack;
  attackBonus: number;
  at: number;
  victims: number[];
}

function flight(id: Attack, range: number): number {
  if (id === 'rain') return 650;
  if (id === 'slash' || id === 'whirl') return 110;
  return 220 + range * 45;
}

const RESPAWN_MS = 3000;
const REPLY_MS = 750;
export const FREEZE_MS = 2000;
const SHIELD_MS = 7000;
const RECOVERY_MS = 3000;

/** Local combat. Heroes share a clock across floors, enemies use their own floor's clock. */
export class Training {
  public readonly targets: Target[];
  private readonly dragons?: Dragons;
  private party: ReturnType<typeof createParty>;
  private now = 0;
  private lastPartyTime = 0;
  private impacts: Impact[] = [];
  private readonly respawns: number[];
  private replyAt = Infinity;
  private events: TrainingEvent[] = [];

  constructor(
    targets: readonly Tile[],
    readonly floor: Floor = 'surface',
    previous?: Training,
    private readonly open: Walkable = () => true,
    private readonly roll: () => number = () => Math.random(),
  ) {
    this.party = previous?.party ?? createParty();
    this.lastPartyTime = this.party.now;
    this.respawns = targets.map(() => Infinity);
    this.targets = targets.map((tile, i) => {
      const hp = floor === 'cave' ? (i === 0 ? 260 : 440) : i === 0 ? 220 : 140;
      const affinities = floor === 'cave' ? dragonStats[i].affinities : {};
      return { tile: { ...tile }, hp, maxHp: hp, respawnMs: 0, affinities };
    });
    if (floor === 'cave')
      this.dragons = new Dragons(this.targets, (damage) => this.hurt(damage), this.open);
  }

  /** Call on entry to an existing floor. Shots and practice counters don't follow the party. */
  public resumeFrom(previous: Training): void {
    this.party = previous.party;
    this.dragons?.away(this.now, this.party.now - this.lastPartyTime);
    this.lastPartyTime = this.party.now;
    this.impacts.length = 0;
    this.replyAt = Infinity;
    this.events.length = 0;
    this.dragons?.drain();
  }

  public get breaths() {
    return this.dragons?.breaths(this.now) ?? [];
  }
  public get fires() {
    return this.dragons?.fires(this.now) ?? [];
  }
  public drainDragonEvents(): DragonEvent[] {
    return this.dragons?.drain() ?? [];
  }

  public dragonFrozen(index: number) {
    return this.dragons?.frozen(index, this.now) ?? false;
  }

  public dragonMode(index: number) {
    return this.dragons?.mode(index);
  }

  public hasSight(from: Tile, to: Tile) {
    return !this.dragons || hasSight(from, to, this.open);
  }

  public restoreRespawn(index: number, remaining: number) {
    if (!this.dragons || !this.targets[index] || !Number.isFinite(remaining) || remaining <= 0)
      return;
    this.dragons.sleep(index, this.now, Math.min(remaining, dragonStats[index].respawn));
  }

  public get selected(): number {
    return this.party.active;
  }
  public get skills(): readonly Skill[] {
    return kits[this.selected];
  }
  public get hero(): Hero {
    return this.party.members[this.selected].hero;
  }
  public get gear(): Readonly<GearStats> {
    return this.party.members[this.selected].gear;
  }

  public setGear(stats: GearStats): void {
    this.party.members[this.selected].gear = { ...stats };
  }

  public select(index: number): void {
    if (!Number.isInteger(index) || !kits[index] || index === this.selected) return;
    this.party.active = index;
    this.impacts.length = 0;
    this.replyAt = Infinity;
  }

  public remaining(slot: number): number {
    return Math.max(0, (this.party.members[this.selected].readyAt[slot] ?? 0) - this.party.now);
  }

  public drain(): TrainingEvent[] {
    const pending = this.events;
    this.events = [];
    return pending;
  }

  public cast(slot: number, from: Tile, target: number): string | null {
    const ability = this.skills[slot];
    if (!ability) return 'Habilidad no disponible.';
    if (this.remaining(slot)) return 'La habilidad se está recargando.';
    const { id, cost, range, cooldown, radius } = ability;
    const hero = this.hero;
    if (hero.mp < cost || (id === 'mana' && hero.mp === cost)) return 'No tienes suficiente maná.';
    if ((id === 'mend' || id === 'heal') && hero.hp >= hero.maxHp) return 'Ya tienes toda la vida.';

    const self = range === 0 || id === 'whirl';
    const aim = self ? from : this.targets[target]?.tile;
    if (!aim || (!self && !this.targets[target].hp)) return 'Elige un objetivo activo.';
    const reach = distance(from, aim);
    if (!(reach <= range)) return 'Objetivo fuera de alcance.';

    if (!self && !this.hasSight(from, aim)) return 'Objetivo fuera de la vista';
    // Lock the targets at cast time. A fleeing dragon keeps incoming projectiles.
    const victims = radius
      ? this.targets.flatMap((enemy, i) =>
          enemy.hp > 0 && distance(aim, enemy.tile) <= radius && this.hasSight(aim, enemy.tile)
            ? [i]
            : [],
        )
      : [target];
    if (!victims.length) return 'No hay objetivos cercanos.';
    this.party.members[this.selected].readyAt[slot] = this.party.now + cooldown;
    hero.mp -= cost;
    syncManaShield(hero);

    if (id === 'heal' || id === 'mend') {
      const amount = Math.min(hero.maxHp - hero.hp, id === 'heal' ? 60 : 35);
      hero.hp += amount;
      this.events.push({ type: 'cast', id, target: -1, delay: 0 }, { type: 'heal', amount });
    } else if (id === 'ward' || id === 'mana') {
      hero.shield = id;
      hero.shieldMs = SHIELD_MS;
      hero.absorb = id === 'ward' ? 32 : hero.mp;
      syncManaShield(hero);
      this.events.push({ type: 'cast', id, target: -1, delay: 0 });
    } else {
      const delay = flight(id, reach);
      this.party.members[this.selected].recoverAt = this.party.now + RECOVERY_MS;
      // Swapping weapons after launch cannot change an in-flight attack.
      this.impacts.push({ id, at: this.now + delay, victims, attackBonus: this.gear.attack });
      this.impacts.sort((a, b) => a.at - b.at);
      this.events.push({ type: 'cast', id, target: self ? -1 : target, delay });
    }
    return null;
  }

  public update(deltaMs: number, from: Tile, reserved: Tile | null = null): void {
    const end = this.now + deltaMs;
    if (!(deltaMs > 0) || !Number.isFinite(end)) return;
    // Resolve events in time order, even when a single frame includes several impacts.
    while (this.now < end) {
      const next = Math.min(
        end,
        this.impacts[0]?.at ?? Infinity,
        this.replyAt,
        ...this.respawns,
        this.dragons?.next(this.now) ?? Infinity,
      );
      this.advance(next);
      while (this.impacts.length && this.impacts[0].at <= this.now) this.hit(this.impacts.shift()!);
      if (this.replyAt <= this.now) this.counter(from);
      this.dragons?.update(this.now, from, reserved);
    }
  }

  private advance(until: number): void {
    const elapsed = until - this.now;
    const before = this.party.now;
    this.party.now += elapsed;
    this.lastPartyTime = this.party.now;
    const seconds = (start: number) =>
      Math.max(0, Math.floor((this.party.now - start) / 1000)) -
      Math.max(0, Math.floor((before - start) / 1000));
    for (const { hero, recoverAt } of this.party.members) {
      hero.mp = Math.min(hero.maxMp, hero.mp + 4 * seconds(0));
      hero.hp = Math.min(hero.maxHp, hero.hp + 6 * seconds(recoverAt));
      if (hero.shield) {
        hero.shieldMs -= elapsed;
        if (hero.shieldMs <= 0) clearShield(hero);
        else syncManaShield(hero);
      }
    }
    this.targets.forEach((dummy, target) => {
      if (dummy.hp || this.dragons) return;
      dummy.respawnMs = Math.max(0, this.respawns[target] - until);
      if (!dummy.respawnMs) {
        dummy.hp = dummy.maxHp;
        this.respawns[target] = Infinity;
        this.events.push({ type: 'revive', target });
      }
    });
    this.now = until;
  }

  private hit({ id, victims, attackBonus }: Impact): void {
    for (const target of victims) {
      const enemy = this.targets[target];
      if (!enemy.hp) continue;
      const hit = resolveHit(id, enemy, this.roll, attackBonus);
      enemy.hp -= hit.amount;
      this.events.push({ type: 'hit', id, target, ...hit });
      if (this.dragons) {
        if (!enemy.hp) this.dragons.defeat(target, this.now);
        else if (id === 'ice') this.dragons.freeze(target, this.now, FREEZE_MS);
        continue;
      }
      if (!enemy.hp) {
        enemy.respawnMs = RESPAWN_MS;
        this.respawns[target] = this.now + RESPAWN_MS;
      }
      if (target !== 0) continue;
      // Only the central dummy can have one pending retaliation. Rapid hits cannot reset it.
      if (!enemy.hp) this.replyAt = Infinity;
      else if (id === 'ice') this.replyAt = this.now + REPLY_MS + FREEZE_MS;
      else if (!Number.isFinite(this.replyAt)) this.replyAt = this.now + REPLY_MS;
    }
  }

  private counter(from: Tile): void {
    this.replyAt = Infinity;
    if (distance(from, this.targets[0].tile) > 6) return;
    this.events.push({ type: 'counter', target: 0, ...this.hurt(computeDamage(16, 4)) });
  }

  private hurt(raw: number) {
    const hero = this.hero;
    const incoming = Math.max(1, raw - this.gear.defense);
    const absorbed = Math.min(incoming, hero.absorb);
    hero.absorb -= absorbed;
    if (hero.shield === 'mana') hero.mp -= absorbed;
    if (!hero.absorb) clearShield(hero);
    const damage = Math.min(this.dragons ? hero.hp : hero.hp - 1, incoming - absorbed);
    hero.hp -= damage;
    if (!hero.hp) hero.hp = hero.maxHp;
    if (damage) this.party.members[this.selected].recoverAt = this.party.now + RECOVERY_MS;
    return { damage, absorbed };
  }
}
