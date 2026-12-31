import { lairs, surface } from './havenreach';
import { GROUND_SLOTS, groundKey, validGround, type GroundRef, type Pile } from './ground';
import { dropsFor, equipment, gear, slots, type GearStats } from './equipment';
import { distance, routeTo, type Tile } from './motion';
import { villagers } from './villagers';
import { newSkills, validSkills, validVeins, type Skills, type Veins } from './trades';

// Frames 0–15 in the original loot atlas, 16–23 for trades. A container owns its contents, even when moved.
export const goods = {
  ...equipment,
  pack: { rarity: 'common' as const, name: 'Mochila', frame: 0, max: 1, size: 60 },
  skin: { rarity: 'common' as const, name: 'Cuchillo de desuello', frame: 1, max: 1 },
  carve: { rarity: 'common' as const, name: 'Cuchillo de carnicero', frame: 2, max: 1 },
  gold: { rarity: 'common' as const, name: 'Monedas de oro', frame: 3, max: 999 },
  scales: { rarity: 'rare' as const, name: 'Escamas de dragón', frame: 4, max: 99 },
  hide: { rarity: 'rare' as const, name: 'Cuero de dragón', frame: 5, max: 99 },
  ham: { rarity: 'common' as const, name: 'Jamón de dragón', frame: 6, max: 99 },
  fang: { rarity: 'rare' as const, name: 'Colmillo de dragón', frame: 7, max: 99 },
  redScales: { rarity: 'epic' as const, name: 'Escamas de dragón magno', frame: 8, max: 99 },
  redHide: { rarity: 'epic' as const, name: 'Cuero de dragón magno', frame: 9, max: 99 },
  ruby: { rarity: 'epic' as const, name: 'Rubí', frame: 10, max: 99 },
  heart: { rarity: 'legendary' as const, name: 'Corazón de dragón', frame: 11, max: 99 },
  pouch: { rarity: 'common' as const, name: 'Bolsa', frame: 12, max: 1, size: 8 },
  sapphire: { rarity: 'veryRare' as const, name: 'Zafiro', frame: 15, max: 99 },
  copper: { rarity: 'common' as const, name: 'Cobre', frame: 16, max: 99 },
  iron: { rarity: 'rare' as const, name: 'Hierro', frame: 17, max: 99 },
  trout: { rarity: 'common' as const, name: 'Trucha', frame: 18, max: 99 },
  roast: { rarity: 'common' as const, name: 'Trucha asada', frame: 19, max: 99 },
  smoked: { rarity: 'common' as const, name: 'Jamón ahumado', frame: 20, max: 99 },
  stew: { rarity: 'rare' as const, name: 'Guiso de expedición', frame: 21, max: 99 },
  satchel: { rarity: 'rare' as const, name: 'Morral de explorador', frame: 22, max: 1, size: 12 },
  greatBag: { rarity: 'epic' as const, name: 'Morral del Magno', frame: 23, max: 1, size: 16 },
};

export type Item = keyof typeof goods;
export type Knife = 'skin' | 'carve';
export type Stack = { id: Item; count: number; inside?: Pack };
export type Pack = (Stack | null)[];
export type CorpseMarker = Readonly<{ id: number; source: number; tile: Tile }>;
interface Contents {
  items: Pack;
  skin: number;
  carve: number;
}
interface Corpse extends Contents {
  source: number;
  tile: Tile;
}
interface Loadout {
  skills?: Skills[];
  equipped: Pack[];
  stash: Pack;
  packs: Pack[];
}
interface Save extends Loadout {
  veins?: Veins;
  bodies: Record<number, Corpse>;
  ground: Record<string, Pile>;
  next: number[];
  companionDrops?: number;
}

function empty(size: number): Pack {
  return Array(size).fill(null);
}

export function stack(id: Item, count = 1): Stack {
  const spec = goods[id];
  return 'size' in spec ? { id, count, inside: empty(spec.size) } : { id, count };
}

function emptyGear() {
  return Array.from({ length: 4 }, () => empty(slots.length));
}

function starter(): Pack {
  const pack = empty(goods.pack.size);
  pack[0] = stack('skin');
  pack[1] = stack('carve');
  pack[2] = stack('pouch');
  return pack;
}

function contains(pack: Pack, target: Pack): boolean {
  return pack === target || pack.some((s) => s?.inside && contains(s.inside, target));
}

function owns(pack: Pack, tool: Knife): boolean {
  return pack.some((s) => s?.id === tool || (s?.inside && owns(s.inside, tool)));
}

function validSlot(pack: Pack, slot: number): boolean {
  return Number.isInteger(slot) && slot >= 0 && slot < pack.length;
}

/**
 * Slots never compact. An explicit drop can reorder, split, merge or fill a bag.
 * Automatic pickup fills existing stacks before using free slots. Only remove
 * the amount the destination actually accepted.
 */
export function move(from: Pack, slot: number, to: Pack, dest?: number, quantity?: number): number {
  const source = from[slot];
  if (!source || !validSlot(from, slot)) return 0;
  const count = quantity ?? source.count;
  if (!Number.isSafeInteger(count) || count < 1 || count > source.count) return 0;
  if (from === to && (dest === undefined || slot === dest)) return 0;
  if (source.inside && contains(source.inside, to)) return 0;
  if (dest !== undefined) {
    if (!validSlot(to, dest)) return 0;
    const other = to[dest];
    if (other?.inside) return move(from, slot, other.inside, undefined, count);
    if (other && other.id !== source.id) {
      if (from !== to) return move(from, slot, to, undefined, count);
      if (count !== source.count) return 0;
      from[slot] = other;
      to[dest] = source;
      return count;
    }
  }
  let left = count;
  const limit = goods[source.id].max;
  for (let i = 0; i < to.length && left; i++) {
    if (dest !== undefined && dest !== i) continue;
    const other = to[i];
    if (other?.id !== source.id) continue;
    const take = Math.min(limit - other.count, left);
    other.count += take;
    left -= take;
  }
  for (let i = 0; i < to.length && left; i++) {
    if (to[i] || (dest !== undefined && dest !== i)) continue;
    const take = Math.min(limit, left);
    to[i] = { ...source, count: take };
    left -= take;
  }
  source.count -= count - left;
  if (!source.count) from[slot] = null;
  return count - left;
}

export function takeAll(from: Pack, to: Pack): number {
  let moved = 0;
  // A hero's backpack must be worn explicitly. A pouch is ordinary cargo.
  for (let slot = 0; slot < from.length; slot++) {
    if (from[slot]?.id !== 'pack') moved += move(from, slot, to);
  }
  return moved;
}

// Harvesting still works after players put other items in the corpse.
function deposit(body: Corpse, ...drops: Stack[]) {
  const incoming: Pack = drops;
  takeAll(incoming, body.items);
  // Each freshly rolled stack is bounded by its item limit, so one extra row
  // per four remaining stacks is always sufficient.
  const extra = Math.ceil(incoming.filter(Boolean).length / 4);
  if (extra) {
    body.items.push(...empty(extra * 4));
    takeAll(incoming, body.items);
  }
}

function validPack(pack: unknown, size: number, onGround = false): pack is Pack {
  return (
    Array.isArray(pack) &&
    pack.length === size &&
    pack.every((s: Stack | null) => {
      if (s === null) return true;
      if (!s || typeof s.id !== 'string' || !Object.hasOwn(goods, s.id)) return false;
      if (s.id === 'pack' && !onGround) return false;
      const spec = goods[s.id];
      if (!Number.isInteger(s.count) || s.count < 1 || s.count > spec.max) return false;
      return 'size' in spec ? validPack(s.inside, spec.size) : s.inside === undefined;
    })
  );
}

function validContents(b: Contents): boolean {
  return (
    Number.isSafeInteger(b?.skin) &&
    b.skin >= 0 &&
    Number.isSafeInteger(b.carve) &&
    b.carve >= 0 &&
    b.items?.length >= 8 &&
    b.items.length % 4 === 0 &&
    validPack(b.items, b.items.length)
  );
}

function pending(body: Corpse) {
  return body.skin > 0 || body.carve > 0 || body.items.some(Boolean);
}

function validLoadout({ packs, equipped, stash, skills }: Loadout) {
  return (
    Array.isArray(packs) &&
    packs.length === 4 &&
    (skills === undefined || validSkills(skills, packs.length)) &&
    packs.every((p) => validPack(p, goods.pack.size) || validPack(p, 0)) &&
    Array.isArray(equipped) &&
    equipped.length === 4 &&
    validPack(stash, 60) &&
    equipped.every(
      (pack, hero) =>
        validPack(pack, slots.length) &&
        pack.every((s, i) => {
          if (!s) return true;
          const piece = gear(s.id);
          return piece?.slot === slots[i] && piece.classes.includes(hero);
        }),
    )
  );
}

function droppedPacks(owner: Loadout) {
  return owner.packs.filter((p) => p.length === 0).length;
}

// Before villagers arrived their tiles could hold loot. Move the whole pile,
// including nested bags and empty slots, without relaxing live drop checks.
function relocateVillagerPile(ground: Save['ground'], key: string, { ref, items }: Pile) {
  if (
    ref.side !== 'ground' ||
    ref.id !== 0 ||
    !villagers.some(({ tile }) => tile.x === ref.tile.x && tile.y === ref.tile.y)
  )
    return false;
  const { map, terrain, spawn } = surface;
  const free: GroundRef[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const next = { ...ref, tile: { x, y } };
      if (validGround(next) && !Object.hasOwn(ground, groundKey(next))) free.push(next);
    }
  }
  free.sort((a, b) => distance(a.tile, ref.tile) - distance(b.tile, ref.tile));
  const next = free.find(({ tile }) => routeTo(spawn, tile, (x, y) => terrain.canStandAt(x, y)));
  if (!next) return false;
  delete ground[key];
  ground[groundKey(next)] = { ref: next, items };
  return true;
}

function read(saved: string | null, guest?: Loadout): Save | undefined {
  if (!saved) return;
  try {
    const state: Save = JSON.parse(saved);
    const owners = guest ? [state, guest] : [state];
    if (!owners.every(validLoadout)) return;
    if (state.veins !== undefined && !validVeins(state.veins)) return;
    const { bodies, next, companionDrops = 0 } = state;
    if (
      !Array.isArray(next) ||
      next.length !== lairs.length ||
      !next.every((n, i) => Number.isSafeInteger(n) && n >= i && n % lairs.length === i) ||
      !bodies ||
      typeof bodies !== 'object' ||
      Array.isArray(bodies)
    )
      return;
    for (const [key, body] of Object.entries(bodies)) {
      const id = Number(key);
      if (
        !Number.isSafeInteger(id) ||
        id < 0 ||
        String(id) !== key ||
        !validContents(body) ||
        body.source !== id % lairs.length ||
        id >= next[body.source] ||
        !Number.isSafeInteger(body.tile?.x) ||
        !Number.isSafeInteger(body.tile?.y)
      )
        return;
    }
    // Existing v2 worlds have four worn backpacks and no ground field yet.
    if (state.ground === undefined) state.ground = {};
    const { ground } = state;
    if (!ground || typeof ground !== 'object' || Array.isArray(ground)) return;
    let backpacks = 0;
    for (const [key, pile] of Object.entries(ground)) {
      if (
        !pile?.ref ||
        pile.ref.path !== undefined ||
        key !== groundKey(pile.ref) ||
        !validPack(pile.items, GROUND_SLOTS, true) ||
        (!validGround(pile.ref) && !relocateVillagerPile(ground, key, pile))
      )
        return;
      backpacks += pile.items.filter((s) => s?.id === 'pack').length;
    }
    // A network view contains the other player's dropped packs but never
    // their private bags. A room save always verifies both full loadouts.
    if (!Number.isInteger(companionDrops) || companionDrops < 0 || companionDrops > 4) return;
    if (guest && companionDrops !== 0) return;
    if (backpacks !== droppedPacks(state) + (guest ? droppedPacks(guest) : companionDrops)) return;
    const seen = new Set<Item>();
    function unique(pack: Pack): boolean {
      for (const item of pack) {
        if (!item) continue;
        if (item.inside && !unique(item.inside)) return false;
        if (goods[item.id].rarity !== 'unique') continue;
        if (seen.has(item.id) || next[1] === 1) return false;
        seen.add(item.id);
      }
      return true;
    }
    if (
      !owners.every((owner) => [...owner.packs, ...owner.equipped, owner.stash].every(unique)) ||
      !Object.values(bodies).every((body) => unique(body.items)) ||
      !Object.values(ground).every((pile) => unique(pile.items))
    )
      return;
    return state;
  } catch {
    // Invalid or truncated browser data must not prevent the game from launching.
  }
}

export class Loot {
  readonly skills: Skills[];
  readonly veins: Veins;
  readonly equipped: Pack[];
  readonly stash: Pack;
  readonly packs: Pack[];
  readonly bodies: Record<number, Corpse>;
  readonly ground: Record<string, Pile>;
  private readonly next: number[];
  private readonly companionDrops?: number;

  constructor(saved: string | null = null, state = read(saved)) {
    this.equipped = state?.equipped ?? emptyGear();
    this.stash = state?.stash ?? empty(60);
    this.packs = state?.packs ?? Array.from({ length: 4 }, starter);
    // Permanent tools live outside the pack. A legacy hero needs no free slot.
    this.skills = state?.skills ?? this.packs.map(newSkills);
    this.veins = state?.veins ?? {};
    this.bodies = state?.bodies ?? {};
    this.ground = state?.ground ?? {};
    this.next = state?.next ?? [0, 1];
    this.companionDrops = state?.companionDrops;
  }

  static restore(saved: string, guest?: Loadout) {
    const state = read(saved, guest);
    if (!state) return undefined;
    return new Loot(null, state);
  }

  /** Share world resources while preserving the visitor’s own loadout and skills. */
  forPlayer({ packs, stash, equipped, skills }: Loadout) {
    const { ground, bodies, next, veins } = this;
    return new Loot(null, { packs, stash, equipped, skills, ground, bodies, next, veins });
  }

  stats(hero: number): GearStats {
    const stats = { attack: 0, defense: 0, speed: 0 };
    for (const stack of this.equipped[hero]) {
      const item = stack && gear(stack.id);
      if (!item) continue;
      stats.attack += item.attack;
      stats.defense += item.defense;
      stats.speed += item.speed;
    }
    return stats;
  }

  nextBody(source: number) {
    return this.next[source];
  }

  get corpses(): readonly CorpseMarker[] {
    return Object.entries(this.bodies).flatMap(([key, body]) =>
      pending(body) ? [{ id: Number(key), source: body.source, tile: body.tile }] : [],
    );
  }

  serialize(companion?: Loadout): string {
    const bodies = Object.fromEntries(
      Object.entries(this.bodies).filter(([, body]) => pending(body)),
    );
    return JSON.stringify({
      packs: this.packs,
      skills: this.skills,
      veins: this.veins,
      equipped: this.equipped,
      stash: this.stash,
      bodies,
      ground: Object.fromEntries(
        Object.entries(this.ground).filter(([, pile]) => pile.items.some(Boolean)),
      ),
      next: this.next,
      companionDrops: companion ? droppedPacks(companion) || undefined : this.companionDrops,
    });
  }

  hasCorpse(id: number): boolean {
    return !!this.bodies[id] && pending(this.bodies[id]);
  }

  looted(id: number): boolean {
    return (
      Number.isSafeInteger(id) &&
      id >= 0 &&
      id < this.next[id % lairs.length] &&
      !this.hasCorpse(id)
    );
  }

  drop(source: number, roll = Math.random, tile: Tile = lairs[source]): number {
    if (source !== 0 && source !== 1) throw new RangeError('Invalid dragon');
    // Use even and odd sequences so a looted ID cannot point at a new kill.
    const id = this.next[source];
    const first = id === source;
    this.next[source] += lairs.length;
    for (const key of Object.keys(this.bodies)) {
      if (!this.hasCorpse(Number(key))) delete this.bodies[Number(key)];
    }
    const body: Corpse = { source, tile: { ...tile }, items: empty(28), skin: 1, carve: 1 };
    this.bodies[id] = body;
    const magno = source === 1;
    const gold = (magno ? 120 : 38) + Math.floor(roll() * (magno ? 81 : 38));
    deposit(body, stack('gold', gold), stack('fang', magno ? 3 : 1));
    if (magno) {
      deposit(body, stack('ruby', 2), stack('heart'));
      if (first || roll() < 0.4) {
        const pouch = stack('pouch');
        pouch.inside![0] = stack('sapphire');
        if (roll() < 0.4) pouch.inside![1] = stack('ruby');
        deposit(body, pouch);
      }
    } else if (roll() < 0.25) deposit(body, stack('sapphire'));
    deposit(body, ...dropsFor(source, first).map((id) => stack(id)));
    return id;
  }

  harvest(id: number, hero: number, tool: Knife): string | null {
    const body = this.bodies[id];
    if (!body?.[tool]) return 'Ya usaste ese cuchillo en este cuerpo.';
    if (!this.packs[hero] || !owns(this.packs[hero], tool))
      return 'Necesitas el ' + goods[tool].name.toLowerCase() + '.';
    body[tool]--;
    if (tool === 'carve') deposit(body, stack('ham', body.source === 1 ? 4 : 2));
    else if (body.source === 1) deposit(body, stack('redScales', 5), stack('redHide', 2));
    else deposit(body, stack('scales', 3), stack('hide'));
    return null;
  }
}
