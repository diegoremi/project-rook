// Frames in the 4 × 4 item atlas. A container owns its contents, even when moved.
export const goods = {
  pack: { name: 'Mochila', frame: 0, max: 1, size: 16 },
  skin: { name: 'Cuchillo de desuello', frame: 1, max: 1 },
  carve: { name: 'Cuchillo de carnicero', frame: 2, max: 1 },
  gold: { name: 'Monedas de oro', frame: 3, max: 999 },
  scales: { name: 'Escamas de dragón', frame: 4, max: 99 },
  hide: { name: 'Cuero de dragón', frame: 5, max: 99 },
  ham: { name: 'Jamón de dragón', frame: 6, max: 99 },
  fang: { name: 'Colmillo de dragón', frame: 7, max: 99 },
  redScales: { name: 'Escamas de dragón magno', frame: 8, max: 99 },
  redHide: { name: 'Cuero de dragón magno', frame: 9, max: 99 },
  ruby: { name: 'Rubí', frame: 10, max: 99 },
  heart: { name: 'Corazón de dragón', frame: 11, max: 99 },
  pouch: { name: 'Bolsa', frame: 12, max: 1, size: 8 },
  crown: { name: 'Corona de oro', frame: 13, max: 1 },
  sword: { name: 'Espada antigua', frame: 14, max: 1 },
  sapphire: { name: 'Zafiro', frame: 15, max: 99 },
};

export type Item = keyof typeof goods;
export type Knife = 'skin' | 'carve';
export type Stack = { id: Item; count: number; inside?: Pack };
export type Pack = (Stack | null)[];
interface Corpse {
  items: Pack;
  skin: number;
  carve: number;
}
interface Save {
  packs: Pack[];
  bodies: (Corpse | null)[];
}

function empty(size: number): Pack {
  return Array(size).fill(null);
}

function stack(id: Item, count = 1): Stack {
  const spec = goods[id];
  return 'size' in spec ? { id, count, inside: empty(spec.size) } : { id, count };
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
  for (let slot = 0; slot < from.length; slot++) moved += move(from, slot, to);
  return moved;
}

// The corpse can grow by full rows when another dragon dies before it is emptied.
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

function validPack(pack: unknown, size: number): pack is Pack {
  return (
    Array.isArray(pack) &&
    pack.length === size &&
    pack.every((s: Stack | null) => {
      if (s === null) return true;
      if (!s || typeof s.id !== 'string' || !Object.hasOwn(goods, s.id)) return false;
      const spec = goods[s.id];
      if (!Number.isInteger(s.count) || s.count < 1 || s.count > spec.max) return false;
      return 'size' in spec ? validPack(s.inside, spec.size) : s.inside === undefined;
    })
  );
}

function read(saved: string | null): Save | undefined {
  if (!saved) return;
  try {
    const state: Save = JSON.parse(saved);
    if (
      Array.isArray(state?.packs) &&
      state.packs.length === 4 &&
      state.packs.every((p) => validPack(p, goods.pack.size)) &&
      Array.isArray(state.bodies) &&
      state.bodies.length === 2 &&
      state.bodies.every(
        (b) =>
          b === null ||
          (Number.isSafeInteger(b.skin) &&
            b.skin >= 0 &&
            Number.isSafeInteger(b.carve) &&
            b.carve >= 0 &&
            b.items?.length >= 8 &&
            b.items.length % 4 === 0 &&
            validPack(b.items, b.items.length)),
      )
    )
      return state;
  } catch {
    // Invalid or truncated browser data must not prevent the game from launching.
  }
}

export class Loot {
  readonly packs: Pack[];
  readonly bodies: (Corpse | null)[];

  constructor(saved: string | null = null) {
    const state = read(saved);
    this.packs = state?.packs ?? Array.from({ length: 4 }, starter);
    this.bodies = state?.bodies ?? [null, null];
  }

  serialize(): string {
    return JSON.stringify({ packs: this.packs, bodies: this.bodies });
  }

  hasCorpse(index: number): boolean {
    const body = this.bodies[index];
    return !!body && (body.skin > 0 || body.carve > 0 || body.items.some(Boolean));
  }

  drop(index: number, roll = Math.random): void {
    if (index !== 0 && index !== 1) return;
    const first = !this.bodies[index];
    const body = this.bodies[index] ?? { items: empty(8), skin: 0, carve: 0 };
    if (!this.hasCorpse(index)) body.items = empty(8);
    this.bodies[index] = body;
    body.skin++;
    body.carve++;
    const magno = index === 1;
    const gold = (magno ? 120 : 38) + Math.floor(roll() * (magno ? 81 : 38));
    deposit(body, stack('gold', gold), stack('fang', magno ? 3 : 1));
    if (magno) {
      deposit(body, stack('ruby', 2), stack('heart'));
      if (first || roll() < 0.4) {
        const pouch = stack('pouch');
        pouch.inside![0] = stack('sapphire');
        const rare = roll();
        if (rare < 0.4) pouch.inside![1] = stack(rare < 0.2 ? 'sword' : 'crown');
        deposit(body, pouch);
      }
    } else if (roll() < 0.25) deposit(body, stack('sapphire'));
  }

  harvest(index: number, hero: number, tool: Knife): string | null {
    const body = this.bodies[index];
    if (!body?.[tool]) return 'Ya usaste ese cuchillo en este cuerpo.';
    if (!this.packs[hero] || !owns(this.packs[hero], tool))
      return 'Necesitas el ' + goods[tool].name.toLowerCase() + '.';
    body[tool]--;
    if (tool === 'carve') deposit(body, stack('ham', index === 1 ? 4 : 2));
    else if (index === 1) deposit(body, stack('redScales', 5), stack('redHide', 2));
    else deposit(body, stack('scales', 3), stack('hide'));
    return null;
  }
}
