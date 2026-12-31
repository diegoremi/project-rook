import type { Item, Loot, Pack } from './loot';
import type { Tile } from './motion';

export const MINING_MS = 2500;
export const RESPAWN_MS = 90_000;
export const BITE_MS = 2000;
export const HOOK_MS = 3000;
export const MEAL_MS = 5 * 60_000;
export const OFFICIAL_XP = 5;
export const MASTER_XP = 15;

export const professions = {
  mining: 'Minería',
  leather: 'Peletería',
  fishing: 'Pesca',
  cooking: 'Cocina',
};
export type Profession = keyof typeof professions;
export type Food = 'roast' | 'smoked' | 'stew';
export type RecipeId = Food | 'satchel' | 'greatBag' | 'hook';

export interface Skills {
  xp: Record<Profession, number>;
  hook: boolean;
  meal?: { id: Food; until: number };
}
export type Veins = Record<string, { charges: number; until: number }>;

export type TradeAction =
  | { type: 'start'; site: string }
  | { type: 'reel' }
  | { type: 'cancel' }
  | { type: 'craft'; recipe: RecipeId }
  | { type: 'eat'; food: Food };

export interface TradeView {
  busy: string[];
  job?: { site: string; phase: 'mining' | 'waiting' | 'bite'; until: number };
  now: number;
}

export interface Site {
  id: string;
  kind: 'ore' | 'fish' | 'bench' | 'fire';
  name: string;
  tile: Tile;
  below: boolean;
  stand: Tile;
  ore?: 'copper' | 'iron';
}

// The marker sits on existing non-walkable terrain. The suggested staging
// tile never changes collisions, dropped items or the character's position.
function site(
  id: string,
  kind: Site['kind'],
  name: string,
  x: number,
  y: number,
  sx: number,
  sy: number,
  ore?: Site['ore'],
): Site {
  return { id, kind, name, tile: { x, y }, stand: { x: sx, y: sy }, below: ore === 'iron', ore };
}
export const sites: readonly Site[] = [
  site('village', 'ore', 'Veta de la aldea', 18, 11, 19, 11, 'copper'),
  site('path', 'ore', 'Veta del sendero', 14, 23, 15, 23, 'copper'),
  site('forest', 'ore', 'Veta del bosque', 7, 19, 8, 19, 'copper'),
  site('iron', 'ore', 'Veta de basalto', 21, 24, 21, 23, 'iron'),
  site('bench', 'bench', 'Banco de Bran', 17, 15, 17, 16),
  site('dock', 'fish', 'Muelle del oeste', 7, 26, 8, 26),
  site('dock2', 'fish', 'Muelle del oeste', 7, 25, 8, 25),
  site('river', 'fish', 'Remanso del puente', 36, 13, 37, 13),
  site('river2', 'fish', 'Remanso del puente', 36, 14, 37, 14),
  site('fire', 'fire', 'Fogata del campamento', 43, 10, 43, 11),
];

export interface Recipe {
  id: RecipeId;
  name: string;
  site: 'bench' | 'fire';
  profession: Profession;
  ingredients: Partial<Record<Item, number>>;
  count: number;
  description: string;
}

export const recipes: readonly Recipe[] = [
  {
    id: 'satchel',
    name: 'Morral de explorador',
    site: 'bench',
    profession: 'leather',
    ingredients: { copper: 2, hide: 1, scales: 3 },
    count: 1,
    description: 'Una bolsa de 12 espacios para tu mochila.',
  },
  {
    id: 'hook',
    name: 'Anzuelo de cobre',
    site: 'bench',
    profession: 'mining',
    ingredients: { copper: 2 },
    count: 1,
    description: 'Mejora la caña de forma permanente. Tienes 3 s para recoger el pez.',
  },
  {
    id: 'greatBag',
    name: 'Morral del Magno',
    site: 'bench',
    profession: 'leather',
    ingredients: { iron: 2, redHide: 2, redScales: 5 },
    count: 1,
    description: 'Una bolsa de 16 espacios para tu mochila.',
  },
  {
    id: 'roast',
    name: 'Trucha asada',
    site: 'fire',
    profession: 'cooking',
    ingredients: { trout: 1 },
    count: 1,
    description: '+2 de vida por segundo durante 5 min al regenerar.',
  },
  {
    id: 'smoked',
    name: 'Jamón ahumado',
    site: 'fire',
    profession: 'cooking',
    ingredients: { ham: 1 },
    count: 1,
    description: '+1 de maná por segundo durante 5 min.',
  },
  {
    id: 'stew',
    name: 'Guiso de expedición',
    site: 'fire',
    profession: 'cooking',
    ingredients: { trout: 1, ham: 1 },
    count: 2,
    description: '+2 de vida y +1 de maná por segundo durante 5 min al regenerar.',
  },
];

export function rank(xp: number) {
  return xp >= MASTER_XP ? 'Maestro' : xp >= OFFICIAL_XP ? 'Oficial' : 'Aprendiz';
}

export function newSkills(): Skills {
  return { xp: { mining: 0, leather: 0, fishing: 0, cooking: 0 }, hook: false };
}

export function isFood(id: unknown): id is Food {
  return id === 'roast' || id === 'smoked' || id === 'stew';
}

const natural = (n: number) => Number.isSafeInteger(n) && n >= 0;

export function validSkills(skills: Skills[], heroes: number) {
  return (
    Array.isArray(skills) &&
    skills.length === heroes &&
    skills.every(
      (s: Skills) =>
        typeof s?.hook === 'boolean' &&
        Object.keys(professions).every((id) => natural(s.xp?.[id as Profession])) &&
        (s.meal === undefined || (isFood(s.meal?.id) && natural(s.meal.until))),
    )
  );
}

export function validVeins(veins: Veins) {
  return (
    !!veins &&
    typeof veins === 'object' &&
    !Array.isArray(veins) &&
    Object.entries(veins).every(
      ([id, v]) =>
        sites.some((s) => s.id === id && s.kind === 'ore') &&
        natural(v?.until) &&
        ((v.charges === 0 && v.until > 0) || (v.charges === 1 && v.until === 0)),
    )
  );
}

export function countItem(pack: Pack, id: Item): number {
  let amount = 0;
  for (const item of pack) {
    if (item?.id === id) amount += item.count;
    if (item?.inside) amount += countItem(item.inside, id);
  }
  return amount;
}

export function foodBonus({ meal }: Pick<Skills, 'meal'>, now: number) {
  const effect = meal && meal.until > now ? meal.id : undefined;
  return {
    hp: effect === 'roast' || effect === 'stew' ? 2 : 0,
    mp: effect === 'smoked' || effect === 'stew' ? 1 : 0,
  };
}

// Refill lazily so respawns survive a suspended room without polling or writes.
export function charges(loot: Loot, site: Site, now: number) {
  if (site.kind !== 'ore') return 0;
  const vein = loot.veins[site.id];
  return !vein || (vein.charges === 0 && vein.until <= now) ? 2 : vein.charges;
}

export function inReach(site: Site, actor: { below: boolean; tile: Tile }) {
  return (
    site.below === actor.below &&
    Math.abs(actor.tile.x - site.tile.x) + Math.abs(actor.tile.y - site.tile.y) === 1
  );
}
