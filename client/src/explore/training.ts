import { computeDamage } from '../game/combat/CombatSystem';
import { isAttack, resolveHit, type Attack, type Affinities, type Affinity } from './affinities';
import { Dragons, dragonStats, type DragonEvent } from './dragons';
import type { GearStats } from './equipment';
import { foodBonus, type Skills } from './trades';
import { distance, hasSight, type Tile, type Walkable } from './motion';

export type { DragonEvent } from './dragons';
export type Floor = 'surface' | 'cave';

export type SkillId = Attack | 'mend' | 'heal' | 'ward' | 'mana';

export interface Skill {
  id: SkillId;
  targeting: 'attack' | 'support' | 'personal';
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
      absorbed?: number;
      affinity: Affinity;
      critical: boolean;
    }
  | { type: 'heal'; amount: number; target?: number }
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
): Skill => ({
  id,
  name,
  description,
  cost,
  range,
  cooldown,
  radius,
  targeting: isAttack(id) ? 'attack' : id === 'heal' || id === 'ward' ? 'support' : 'personal',
});

const HEAL_AMOUNT = 60;
export const WARD_ABSORB = 32;
const SHIELD_MS = 7000;

export const kits: readonly (readonly Skill[])[] = [
  [
    skill('slash', 'Corte', 'Golpea con la espada a un objetivo cercano.', 0, 1, 650),
    skill('mend', 'Curar', 'Recupera hasta 35 puntos de vida.', 12, 0, 4500),
    skill(
      'whirl',
      'Torbellino',
      'Golpea a los enemigos adyacentes y provoca a los dragones alcanzados durante 2,5 s.',
      18,
      1,
      2600,
      1,
    ),
  ],
  [
    skill('light', 'Luz sacra', 'Lanza un rayo de luz al objetivo.', 4, 5, 750),
    skill('heal', 'Sanación', `Restaura hasta ${HEAL_AMOUNT} puntos de vida.`, 16, 5, 3500),
    skill(
      'ward',
      'Barrera',
      `Absorbe hasta ${WARD_ABSORB} de daño durante ${SHIELD_MS / 1000} s.`,
      20,
      5,
      8500,
    ),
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

export interface Hero {
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  shield: 'ward' | 'mana' | null;
  shieldMs: number;
  absorb: number;
}

export interface Target {
  kind: 'player' | 'practice' | 'monster';
  tile: Tile;
  affinities: Affinities;
  hp: number;
  maxHp: number;
  respawnMs: number;
  shieldMs: number;
  absorb: number;
}

function adventurer(hp: number, mp: number) {
  const hero: Hero = { hp, maxHp: hp, mp, maxMp: mp, shield: null, shieldMs: 0, absorb: 0 };
  const gear: GearStats = { attack: 0, defense: 0, speed: 0 };
  return { hero, gear, meal: undefined as Skills['meal'], readyAt: [] as number[], recoverAt: 0 };
}

function createParty() {
  return {
    active: 0,
    now: 0,
    members: [adventurer(160, 70), adventurer(115, 120), adventurer(100, 150), adventurer(125, 90)],
  };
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
const RECOVERY_MS = 3000;

// Not a monster index. This slot can only be addressed by a friendly spell.
export const ALLY = 100;
export interface Participant {
  id: number;
  battle: Training;
  tile: Tile;
  reserved: Tile | null;
}

export interface BattleView {
  targets: Target[];
  breaths: ReturnType<Dragons['breaths']>;
  fires: ReturnType<Dragons['fires']>;
  modes: ReturnType<Training['dragonMode']>[];
  frozen: boolean[];
  pursuit: (Tile | undefined)[];
  aggro?: (number | null)[];
  cooldowns: number[];
}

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
  ally?: { hero: Hero; tile: Tile; selected: number };
  private view?: BattleView;

  constructor(
    targets: readonly Tile[],
    readonly floor: Floor = 'surface',
    previous?: Training,
    private readonly open: Walkable = () => true,
    private readonly roll: () => number = () => Math.random(),
    shared?: Training,
  ) {
    this.party = previous?.party ?? createParty();
    this.lastPartyTime = this.party.now;
    // The room owns one set of creatures. Casters keep their own cooldowns,
    // impacts and party members even if both tabs choose the same class.
    if (shared) {
      this.targets = shared.targets;
      this.respawns = shared.respawns;
      this.dragons = shared.dragons;
      this.now = shared.now;
      return;
    }
    this.respawns = targets.map(() => Infinity);
    this.targets = targets.map((tile, i): Target => {
      const hp = floor === 'cave' ? (i === 0 ? 260 : 440) : i === 0 ? 220 : 140;
      const affinities = floor === 'cave' ? dragonStats[i].affinities : {};
      // The central sparring partner can receive both offensive and friendly spells.
      const kind = floor === 'cave' ? 'monster' : i === 0 ? 'player' : 'practice';
      return {
        kind,
        tile: { ...tile },
        hp,
        maxHp: hp,
        respawnMs: 0,
        affinities,
        shieldMs: 0,
        absorb: 0,
      };
    });
    if (floor === 'cave')
      this.dragons = new Dragons(this.targets, (damage) => this.hurt(damage), this.open);
  }

  /** Call on entry to an existing floor. Shots and practice counters don't follow the party. */
  public resumeFrom(previous: Training): void {
    this.party = previous.party;
    const away = this.party.now - this.lastPartyTime;
    this.dragons?.away(this.now, away);
    this.tickWards(away);
    this.lastPartyTime = this.party.now;
    this.impacts.length = 0;
    this.replyAt = Infinity;
    this.events.length = 0;
    this.dragons?.drain();
  }

  public get breaths() {
    return this.view?.breaths ?? this.dragons?.breaths(this.now) ?? [];
  }
  public get fires() {
    return this.view?.fires ?? this.dragons?.fires(this.now) ?? [];
  }
  public drainDragonEvents(): DragonEvent[] {
    return this.dragons?.drain() ?? [];
  }

  public dragonFrozen(index: number) {
    return this.view?.frozen[index] ?? this.dragons?.frozen(index, this.now) ?? false;
  }

  public dragonMode(index: number): import('./dragons').DragonMode | undefined {
    return this.view?.modes[index] ?? this.dragons?.mode(index);
  }

  dragonAim(index: number): Tile | undefined {
    return this.view?.pursuit[index] ?? this.dragons?.pursuit(index);
  }

  dragonFocus(index: number) {
    return this.view ? (this.view.aggro?.[index] ?? undefined) : this.dragons?.focus(index);
  }

  forgetPlayer(id: number) {
    this.dragons?.forgetPlayer(id);
  }

  inTerritory(index: number, from: Tile) {
    return this.dragons?.inTerritory(index, from) ?? true;
  }

  snapshot(shared?: BattleView): BattleView {
    // Creatures and effects belong to the floor. Each caster has private cooldowns.
    const cooldowns = this.skills.map((_, i) => this.remaining(i));
    if (shared?.targets === this.targets) return { ...shared, cooldowns };
    return {
      targets: this.targets,
      breaths: this.breaths,
      fires: this.fires,
      modes: this.targets.map((_, i) => this.dragonMode(i)),
      frozen: this.targets.map((_, i) => this.dragonFrozen(i)),
      pursuit: this.targets.map((_, i) => this.dragonAim(i)),
      aggro: this.dragons ? this.targets.map((_, i) => this.dragonFocus(i) ?? null) : undefined,
      cooldowns,
    };
  }

  display(view: BattleView, hero: Hero) {
    this.view = view;
    Object.assign(this.hero, hero);
    view.targets.forEach((target, i) => {
      const { affinities } = this.targets[i];
      Object.assign(this.targets[i], target, { affinities });
    });
  }

  public hasSight(from: Tile, to: Tile) {
    return !this.dragons || hasSight(from, to, this.open);
  }

  public canAim(skill: Skill, from: Tile, to: Tile) {
    if (skill.targeting !== 'support' || this.dragons) return this.hasSight(from, to);
    // The practice figures are solid in Tiled, but don't block spells like walls do.
    return hasSight(
      from,
      to,
      (x, y) => this.open(x, y) || this.targets.some(({ tile }) => tile.x === x && tile.y === y),
    );
  }

  private tickWards(elapsed: number) {
    for (const recipient of this.targets) {
      if (!recipient.shieldMs) continue;
      recipient.shieldMs = Math.max(0, recipient.shieldMs - elapsed);
      if (!recipient.shieldMs) recipient.absorb = 0;
    }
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
  public get partner(): number {
    return this.skills.some((skill) => skill.targeting === 'support')
      ? this.targets.findIndex((t) => t.kind === 'player')
      : -1;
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
    if (this.view) return this.view.cooldowns[slot] ?? 0;
    return Math.max(0, (this.party.members[this.selected].readyAt[slot] ?? 0) - this.party.now);
  }

  public drain(): TrainingEvent[] {
    const pending = this.events;
    this.events = [];
    return pending;
  }

  /** Check a support recipient before walking and again at the moment of casting. */
  public supportError(skill: Skill, target: number): string | null {
    const self = target === -1;
    const recipient = self ? this.hero : target === ALLY ? this.ally?.hero : this.targets[target];
    if (
      !recipient ||
      (!self &&
        (skill.targeting !== 'support' ||
          (target !== ALLY && this.targets[target]?.kind !== 'player')))
    )
      return 'Solo puedes ayudar a un jugador.';
    if (!recipient.hp) return 'El objetivo se está recuperando.';
    if ((skill.id === 'heal' || skill.id === 'mend') && recipient.hp >= recipient.maxHp)
      return self ? 'Ya tienes toda la vida.' : 'El objetivo ya tiene toda la vida.';
    return null;
  }

  public cast(slot: number, from: Tile, target: number): string | null {
    const ability = this.skills[slot];
    if (!ability) return 'Habilidad no disponible.';
    if (this.remaining(slot)) return 'La habilidad se está recargando.';
    const { id, cost, range, cooldown, radius } = ability;
    const hero = this.hero;
    if (hero.mp < cost || (id === 'mana' && hero.mp === cost)) return 'No tienes suficiente maná.';
    if (ability.targeting !== 'attack') {
      const error = this.supportError(ability, target);
      if (error) return error;
    }
    const self = (ability.targeting !== 'attack' && target === -1) || id === 'whirl';
    const ally = target === ALLY && ability.targeting === 'support' ? this.ally : undefined;
    const aim = self ? from : (ally?.tile ?? this.targets[target]?.tile);
    if (!aim || (!self && !ally && !this.targets[target].hp)) return 'Elige un objetivo activo.';
    const reach = distance(from, aim);
    if (!(reach <= range)) return 'Objetivo fuera de alcance.';

    if (!self && !this.canAim(ability, from, aim)) return 'Objetivo fuera de la vista';
    if (!self && ability.targeting === 'attack' && !this.inTerritory(target, from))
      return 'Entra en la guarida para atacar.';
    // Lock the targets at cast time. A fleeing dragon keeps incoming projectiles.
    const victims = radius
      ? this.targets.flatMap((enemy, i) =>
          enemy.hp > 0 &&
          this.inTerritory(i, from) &&
          distance(aim, enemy.tile) <= radius &&
          this.hasSight(aim, enemy.tile)
            ? [i]
            : [],
        )
      : [target];
    if (!victims.length) return 'No hay objetivos cercanos.';
    this.party.members[this.selected].readyAt[slot] = this.party.now + cooldown;
    hero.mp -= cost;
    syncManaShield(hero);

    const recipient = self ? hero : (ally?.hero ?? this.targets[target]);
    if (id === 'heal' || id === 'mend') {
      const amount = Math.min(recipient.maxHp - recipient.hp, id === 'heal' ? HEAL_AMOUNT : 35);
      recipient.hp += amount;
      this.events.push(
        { type: 'cast', id, target, delay: 0 },
        self ? { type: 'heal', amount } : { type: 'heal', amount, target },
      );
    } else if (id === 'ward' || id === 'mana') {
      if (self) hero.shield = id;
      if (ally) ally.hero.shield = 'ward';
      recipient.shieldMs = SHIELD_MS;
      recipient.absorb = id === 'ward' ? WARD_ABSORB : hero.mp;
      this.events.push({ type: 'cast', id, target, delay: 0 });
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

  // Only the inventory owner can change meals. Keep the effect with its
  // party member across vocation changes and floor transitions.
  setMeals(meals: readonly Skills['meal'][]) {
    this.party.members.forEach((member, index) => {
      member.meal = meals[index];
    });
  }

  public update(deltaMs: number, from: Tile, reserved: Tile | null = null): void {
    this.updateParty(deltaMs, [{ id: 0, battle: this, tile: from, reserved }]);
  }

  /** Advance a floor once, resolving attacks from both players on one timeline. */
  public updateParty(deltaMs: number, players: readonly Participant[], wallNow = Date.now()) {
    const end = this.now + deltaMs;
    if (!(deltaMs > 0) || !Number.isFinite(end)) return;
    const solo = players.length === 1 && players[0].battle === this;
    const actors =
      this.dragons && !solo
        ? players.map(({ id, tile, reserved, battle }) => ({
            id,
            tile,
            reserved,
            hurt: (raw: number) => battle.hurt(raw),
          }))
        : undefined;
    // Resolve events in time order, even when a single frame includes several impacts.
    while (this.now < end) {
      let next = Math.min(end, ...this.respawns, this.dragons?.next(this.now) ?? Infinity);
      for (const { battle } of players)
        next = Math.min(next, battle.impacts[0]?.at ?? Infinity, battle.replyAt);
      this.advance(next, wallNow);
      for (const { battle, tile, id } of players) {
        if (!solo) battle.advanceHero(next, wallNow);
        while (battle.impacts.length && battle.impacts[0].at <= next)
          battle.hit(battle.impacts.shift()!, id);
        if (battle.replyAt <= next) battle.counter(tile);
      }
      if (solo) this.dragons?.update(next, players[0].tile, players[0].reserved, players[0].id);
      else if (actors) this.dragons?.updateParty(next, actors);
    }
  }

  private advanceHero(until: number, wallNow: number): void {
    const elapsed = until - this.now;
    const before = this.party.now;
    this.party.now += elapsed;
    this.lastPartyTime = this.party.now;
    const seconds = (start: number) =>
      Math.max(0, Math.floor((this.party.now - start) / 1000)) -
      Math.max(0, Math.floor((before - start) / 1000));
    const manaTicks = seconds(0);
    for (const member of this.party.members) {
      const { hero, recoverAt } = member;
      const bonus = member.meal ? foodBonus(member, wallNow) : undefined;
      if (hero.mp < hero.maxMp)
        hero.mp = Math.min(hero.maxMp, hero.mp + (4 + (bonus?.mp ?? 0)) * manaTicks);
      if (hero.hp < hero.maxHp)
        hero.hp = Math.min(hero.maxHp, hero.hp + (6 + (bonus?.hp ?? 0)) * seconds(recoverAt));
      if (hero.shield) {
        hero.shieldMs -= elapsed;
        if (hero.shieldMs <= 0) clearShield(hero);
        else syncManaShield(hero);
      }
    }
    this.now = until;
  }

  private advance(until: number, wallNow: number) {
    this.tickWards(until - this.now);
    this.advanceHero(until, wallNow);
    this.targets.forEach((dummy, target) => {
      if (dummy.hp || this.dragons) return;
      dummy.respawnMs = Math.max(0, this.respawns[target] - until);
      if (!dummy.respawnMs) {
        dummy.hp = dummy.maxHp;
        this.respawns[target] = Infinity;
        this.events.push({ type: 'revive', target });
      }
    });
  }

  private hit({ id, victims, attackBonus }: Impact, attacker: number): void {
    for (const target of victims) {
      const enemy = this.targets[target];
      if (!enemy.hp) continue;
      // Count protection as effective health before applying the lethal damage cap.
      const hit = resolveHit(
        id,
        { hp: enemy.hp + enemy.absorb, affinities: enemy.affinities },
        this.roll,
        attackBonus,
      );
      const absorbed = Math.min(enemy.absorb, hit.amount);
      enemy.absorb -= absorbed;
      if (!enemy.absorb) enemy.shieldMs = 0;
      hit.amount -= absorbed;
      enemy.hp -= hit.amount;
      this.events.push({ type: 'hit', id, target, ...hit, ...(absorbed ? { absorbed } : {}) });
      if (this.dragons) {
        if (!enemy.hp) this.dragons.defeat(target, this.now);
        else {
          this.dragons.hit(target, attacker, hit.amount, this.now, id === 'whirl');
          if (id === 'ice') this.dragons.freeze(target, this.now, FREEZE_MS);
        }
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
