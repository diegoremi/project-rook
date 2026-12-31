import { goods, move, stack, type Item, type Loot, type Pack } from './loot';
import type { Tile } from './motion';
import {
  BITE_MS,
  HOOK_MS,
  MEAL_MS,
  MINING_MS,
  OFFICIAL_XP,
  RESPAWN_MS,
  charges,
  inReach,
  isFood,
  professions,
  rank,
  recipes,
  sites,
  type Profession,
  type Site,
  type Skills,
  type TradeAction,
  type TradeView,
} from './trades';

export interface Trader {
  id: number;
  selected: number;
  tile: Tile;
  below: boolean;
  hero: { hp: number };
  progress: number;
}

export interface TradeResult {
  changed: boolean;
  refresh: boolean;
  notice?: string;
}

interface Job {
  site: Site;
  hero: number;
  tile: Tile;
  hp: number;
  phase: 'mining' | 'waiting' | 'bite';
  until: number;
}

const idle: TradeResult = { changed: false, refresh: false };
const message = (notice: string, refresh = false): TradeResult => ({
  changed: false,
  refresh,
  notice,
});
const noRoom = 'Necesitas espacio en la mochila.';

function success(skills: Skills, profession: Profession, notice: string): TradeResult {
  const old = skills.xp[profession];
  const updated = Math.min(Number.MAX_SAFE_INTEGER, old + 1);
  skills.xp[profession] = updated;
  const promotion = rank(old) === rank(updated) ? '' : ' · ' + rank(updated);
  return {
    changed: true,
    refresh: true,
    notice: notice + ' · ' + professions[profession] + ' +1' + promotion,
  };
}

// Only the worn backpack and its contents count. Never touch the stash,
// another character's inventory, the ground or a temporarily opened corpse.
function consume(pack: Pack, id: Item, count: number): number {
  for (let slot = 0; slot < pack.length && count; slot++) {
    const item = pack[slot];
    if (item?.inside) count = consume(item.inside, id, count);
    if (item?.id !== id) continue;
    const amount = Math.min(count, item.count);
    item.count -= amount;
    count -= amount;
    if (!item.count) pack[slot] = null;
  }
  return count;
}

function craft(loot: Loot, actor: Trader, id: unknown): TradeResult {
  const recipe = recipes.find((r) => r.id === id);
  if (!recipe) return message('Receta desconocida.');
  const station = sites.find((s) => s.id === recipe.site)!;
  if (!inReach(station, actor)) return message('Acércate a ' + station.name + '.');
  const skills = loot.skills[actor.selected];
  if (recipe.id === 'hook' && skills.hook) return message('Tu caña ya tiene el anzuelo de cobre.');

  // A recipe can free a slot for its own output. Use a scratch copy so even
  // a partial stack merge (e.g. only one stew fits) rolls back completely.
  const pack = structuredClone(loot.packs[actor.selected]);
  for (const [item, count] of Object.entries(recipe.ingredients)) {
    if (consume(pack, item as Item, count))
      return message('Falta material · ' + goods[item as Item].name);
  }
  if (recipe.id === 'hook') skills.hook = true;
  else if (move([stack(recipe.id, recipe.count)], 0, pack) !== recipe.count) return message(noRoom);
  loot.packs[actor.selected] = pack;
  return success(
    skills,
    recipe.profession,
    recipe.name + (recipe.count > 1 ? ' ×' + recipe.count : ''),
  );
}

function eat(loot: Loot, actor: Trader, food: unknown, now: number): TradeResult {
  if (!isFood(food)) return message('Elige una comida preparada.');
  const pack = loot.packs[actor.selected];
  if (consume(pack, food, 1)) return message('Esa comida ya no está en tu mochila.');
  loot.skills[actor.selected].meal = { id: food, until: now + MEAL_MS };
  return {
    changed: true,
    refresh: true,
    notice: goods[food].name + ' · Efecto activo durante 5 min.',
  };
}

/** Transient reservations are keyed by simulation identity. No socket, seat,
 * transport, actor-provided clock or in-flight job belongs in a save. */
export class TradeSession {
  private readonly jobs = new Map<number, Job>();

  constructor(private readonly random = Math.random) {}

  hasJob(id: number) {
    return this.jobs.has(id);
  }

  cancel(id: number) {
    return this.jobs.delete(id);
  }

  view(id: number, now: number): TradeView {
    const view: TradeView = { now, busy: [] };
    for (const [owner, job] of this.jobs) {
      if (owner !== id) view.busy.push(job.site.id);
      else
        view.job = {
          site: job.site.id,
          phase: job.phase,
          until: job.phase === 'waiting' ? 0 : job.until,
        };
    }
    return view;
  }

  act(loot: Loot, actor: Trader, raw: unknown, now: number): TradeResult {
    if (!raw || typeof raw !== 'object') return idle;
    const action = raw as TradeAction;
    const job = this.jobs.get(actor.id);
    if (action.type === 'cancel')
      return this.cancel(actor.id) ? message('Acción cancelada.', true) : idle;
    if (job) {
      if (this.interrupted(actor, job)) return this.interrupt(actor.id);
      if (action.type !== 'reel' || job.phase === 'mining')
        return message('Ya tienes una acción en curso.');
      this.cancel(actor.id);
      if (job.phase === 'waiting')
        return message('Demasiado pronto. Espera a que se hunda el flotador.', true);
      if (now >= job.until) return message('La trucha escapó.', true);
      if (!move([stack('trout')], 0, loot.packs[actor.selected])) return message(noRoom, true);
      return success(loot.skills[actor.selected], 'fishing', 'Trucha ×1');
    }
    if (actor.hero.hp <= 0 || actor.progress || !loot.skills[actor.selected])
      return message('Debes estar en pie y quieto.');
    if (!loot.packs[actor.selected]?.length) return message('Recupera tu mochila primero.');
    switch (action.type) {
      case 'start':
        return this.start(loot, actor, action.site, now);
      case 'craft':
        return craft(loot, actor, action.recipe);
      case 'eat':
        return eat(loot, actor, action.food, now);
      default:
        return idle;
    }
  }

  private start(loot: Loot, actor: Trader, id: unknown, now: number): TradeResult {
    const site = sites.find((s) => s.id === id);
    if (!site || (site.kind !== 'fish' && !site.ore))
      return message('Elige una veta o un puesto de pesca.');
    if (!inReach(site, actor)) return message('Acércate un poco más.');
    for (const job of this.jobs.values()) {
      if (job.site === site)
        return message(site.ore ? 'La veta está ocupada.' : 'Elige el otro puesto de pesca.');
    }
    const skills = loot.skills[actor.selected];
    if (site.ore === 'iron' && skills.xp.mining < OFFICIAL_XP)
      return message('Necesitas ser Oficial de Minería.');
    if (site.ore && !charges(loot, site, now)) return message('La veta está agotada.');
    const item = site.ore ?? 'trout';
    if (!loot.packs[actor.selected].some((s) => !s || (s.id === item && s.count < goods[item].max)))
      return message(noRoom);
    const wait = site.ore ? MINING_MS : 2000 + Math.floor(this.random() * 3000);
    this.jobs.set(actor.id, {
      site,
      hero: actor.selected,
      tile: { ...actor.tile },
      hp: actor.hero.hp,
      phase: site.ore ? 'mining' : 'waiting',
      until: now + wait,
    });
    return { changed: false, refresh: true };
  }

  private interrupted(actor: Trader, job: Job) {
    return (
      actor.hero.hp <= 0 ||
      actor.hero.hp < job.hp ||
      actor.progress !== 0 ||
      actor.selected !== job.hero ||
      actor.below !== job.site.below ||
      actor.tile.x !== job.tile.x ||
      actor.tile.y !== job.tile.y
    );
  }

  private interrupt(id: number) {
    this.cancel(id);
    return message('Acción interrumpida.', true);
  }

  tick(loot: Loot, actor: Trader, now: number, damaged = false): TradeResult {
    const job = this.jobs.get(actor.id);
    if (!job) return idle;
    if (damaged || this.interrupted(actor, job)) return this.interrupt(actor.id);
    job.hp = actor.hero.hp;
    if (now < job.until) return idle;
    const skills = loot.skills[actor.selected];
    if (job.phase === 'waiting') {
      // Begin the entire reaction window when the bite is actually announced.
      job.phase = 'bite';
      job.until = now + (skills.hook ? HOOK_MS : BITE_MS);
      return message('¡Picó! Recoge la caña.', true);
    }
    this.cancel(actor.id);
    if (job.phase === 'bite') return message('La trucha escapó.', true);
    const { site } = job;
    const left = charges(loot, site, now);
    if (!left || !site.ore) return message('La veta está agotada.', true);
    if (!move([stack(site.ore)], 0, loot.packs[actor.selected])) return message(noRoom, true);
    loot.veins[site.id] = { charges: left - 1, until: left === 1 ? now + RESPAWN_MS : 0 };
    return success(skills, 'mining', goods[site.ore].name + ' ×1');
  }
}
