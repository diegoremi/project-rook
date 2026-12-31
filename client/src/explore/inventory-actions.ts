import { cavern, lairs } from './havenreach';
import { GROUND_SLOTS, groundKey, validGround, type GroundRef } from './ground';
import { gear, slots } from './equipment';
import { type Item, type Knife, type Loot, type Pack, move, takeAll } from './loot';
import { DRAGON_LEASH } from './dragons';
import { distance, type Tile } from './motion';

export type Container =
  | { side: 'gear' | 'pack' | 'loot' | 'stash'; id: number; path?: number[] }
  | GroundRef;
export type Action =
  | { type: 'drop'; source: number; tile: Tile }
  | { type: 'harvest'; body: number; hero: number; tool: Knife }
  | { type: 'take'; body: number; to: Container }
  | { type: 'gather'; from: GroundRef; to: Container }
  | { type: 'placePack'; hero: number; to: GroundRef }
  | {
      type: 'move';
      from: Container;
      slot: number;
      item: Item;
      to: Container;
      dest?: number;
      count: number;
    };

const index = (n: number) => Number.isSafeInteger(n) && n >= 0;
export function container(loot: Loot, ref: Container): Pack | undefined {
  if (!ref || !index(ref.id)) return;
  const { side, id, path = [] } = ref;
  if (!Array.isArray(path)) return;
  let pack: Pack | undefined;
  switch (side) {
    case 'ground':
      if (!validGround(ref)) return;
      pack = loot.ground[groundKey(ref)]?.items;
      break;
    case 'gear':
      return path.length ? undefined : loot.equipped[id];
    case 'stash':
      if (id !== 0) return;
      pack = loot.stash;
      break;
    case 'pack':
      pack = loot.packs[id];
      break;
    case 'loot':
      pack = loot.bodies[id]?.items;
      break;
    default:
      return;
  }
  for (const slot of path) {
    if (!index(slot)) return;
    pack = pack?.[slot]?.inside;
  }
  return pack;
}

function floor(ref: Container) {
  if (ref.side === 'ground') return ref.id;
  if (ref.side === 'loot') return 1;
}

// Build a new pile only after a valid transfer. Never persist arbitrary
// properties from the request or create an empty pile after a failed move.
function put(loot: Loot, from: Pack, slot: number, to: Container, dest?: number, count?: number) {
  const target = container(loot, to);
  if (from[slot]?.id === 'pack') {
    if (to.side === 'pack' && target?.length === 0 && dest === undefined) {
      loot.packs[to.id] = from[slot]!.inside!;
      from[slot] = null;
      return true;
    }
    if (to.side !== 'ground' || to.path?.length || (dest !== undefined && target?.[dest]?.inside))
      return false;
  }
  if (target) return move(from, slot, target, dest, count) > 0;
  if (
    to.side !== 'ground' ||
    !validGround(to) ||
    (to.path !== undefined && (!Array.isArray(to.path) || to.path.length))
  )
    return false;
  const items: Pack = Array(GROUND_SLOTS).fill(null);
  if (!move(from, slot, items, dest, count)) return false;
  const { x, y } = to.tile;
  loot.ground[groundKey(to)] = { ref: { side: 'ground', id: to.id, tile: { x, y } }, items };
  return true;
}

// An equip is a swap, so the displaced piece always has somewhere to go,
// even with a full backpack. No generic transfer may write to a worn slot.
export function applyAction(loot: Loot, input: unknown): boolean {
  if (!input || typeof input !== 'object') return false;
  const action = input as Action;
  if (!execute(loot, action)) return false;
  if ((action.type === 'move' || action.type === 'gather') && action.from.side === 'ground') {
    const key = groundKey(action.from);
    if (!loot.ground[key].items.some(Boolean)) delete loot.ground[key];
  }
  return true;
}

function execute(loot: Loot, action: Action): boolean {
  switch (action.type) {
    case 'placePack': {
      const { hero, to } = action;
      if (!index(hero) || !loot.packs[hero]?.length || to?.side !== 'ground') return false;
      const worn: Pack = [{ id: 'pack', count: 1, inside: loot.packs[hero] }];
      if (!put(loot, worn, 0, to)) return false;
      loot.packs[hero] = [];
      return true;
    }
    case 'gather': {
      if (action.from?.side !== 'ground') return false;
      const from = container(loot, action.from);
      const to = container(loot, action.to);
      return !!(
        from &&
        to &&
        (action.to.side === 'pack' || action.to.side === 'stash') &&
        takeAll(from, to)
      );
    }
    case 'drop': {
      const { source, tile } = action;
      if (
        !index(source) ||
        !lairs[source] ||
        !tile ||
        !index(tile.x) ||
        !index(tile.y) ||
        !cavern.terrain.canStandAt(tile.x, tile.y) ||
        distance(tile, lairs[source]) > DRAGON_LEASH
      )
        return false;
      loot.drop(source, Math.random, { x: tile.x, y: tile.y });
      return true;
    }
    case 'harvest': {
      const { body, hero, tool } = action;
      return (
        index(body) &&
        index(hero) &&
        (tool === 'skin' || tool === 'carve') &&
        !loot.harvest(body, hero, tool)
      );
    }
    case 'take': {
      const to = container(loot, action.to);
      const body = index(action.body) && loot.bodies[action.body];
      return !!(
        body &&
        to &&
        (action.to.side === 'pack' || action.to.side === 'stash') &&
        takeAll(body.items, to)
      );
    }
    case 'move': {
      const { slot, dest, count } = action;
      const from = container(loot, action.from);
      if (
        !from ||
        !action.to ||
        !index(slot) ||
        !index(count) ||
        !count ||
        (dest !== undefined && !index(dest))
      )
        return false;
      const item = from[slot];
      if (!item || item.id !== action.item || count > item.count) return false;
      const start = floor(action.from),
        end = floor(action.to);
      if (start !== undefined && end !== undefined && start !== end) return false;
      if (action.to.side === 'gear') {
        const to = container(loot, action.to);
        const spec = gear(item.id);
        if (!to || action.from.side === 'gear' || !spec || !spec.classes.includes(action.to.id))
          return false;
        const place = slots.indexOf(spec.slot);
        if (dest !== undefined && dest !== place) return false;
        from[slot] = to[place];
        to[place] = item;
        return true;
      }
      return put(loot, from, slot, action.to, dest, count);
    }
    default:
      return false;
  }
}
