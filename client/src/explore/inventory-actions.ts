import { cavern, lairs } from './havenreach';
import { gear, slots } from './equipment';
import { type Item, type Knife, type Loot, type Pack, move, takeAll } from './loot';
import type { Tile } from './motion';

export type Container = { side: 'gear' | 'pack' | 'loot' | 'stash'; id: number; path?: number[] };
export type Action =
  | { type: 'drop'; source: number; tile: Tile }
  | { type: 'harvest'; body: number; hero: number; tool: Knife }
  | { type: 'take'; body: number; to: Container }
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

// An equip is a swap, so the displaced piece always has somewhere to go,
// even with a full backpack. No generic transfer may write to a worn slot.
export function applyAction(loot: Loot, input: unknown): boolean {
  if (!input || typeof input !== 'object') return false;
  const action = input as Action;
  switch (action.type) {
    case 'drop': {
      const { source, tile } = action;
      if (
        !index(source) ||
        !lairs[source] ||
        !tile ||
        !index(tile.x) ||
        !index(tile.y) ||
        !cavern.terrain.canStandAt(tile.x, tile.y) ||
        Math.max(Math.abs(tile.x - lairs[source].x), Math.abs(tile.y - lairs[source].y)) > 10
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
      const to = container(loot, action.to);
      if (
        !from ||
        !to ||
        !index(slot) ||
        !index(count) ||
        !count ||
        (dest !== undefined && !index(dest))
      )
        return false;
      const item = from[slot];
      if (!item || item.id !== action.item || count > item.count) return false;
      if (action.to.side === 'gear') {
        const spec = gear(item.id);
        if (action.from.side === 'gear' || !spec || !spec.classes.includes(action.to.id))
          return false;
        const place = slots.indexOf(spec.slot);
        if (dest !== undefined && dest !== place) return false;
        from[slot] = to[place];
        to[place] = item;
        return true;
      }
      return move(from, slot, to, dest, count) > 0;
    }
    default:
      return false;
  }
}
