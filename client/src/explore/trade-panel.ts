import { heroes } from './equipment';
import { goods, type Item, type Loot } from './loot';
import type { Tile } from './motion';
import { tradeIcon } from './trade-icons';
import {
  BITE_MS,
  HOOK_MS,
  MINING_MS,
  OFFICIAL_XP,
  MASTER_XP,
  charges,
  countItem,
  inReach,
  isFood,
  professions,
  rank,
  recipes,
  sites,
  type Profession,
  type Recipe,
  type Site,
  type TradeAction,
  type TradeView,
} from './trades';
import './trade-panel.css';

export interface TradeControls {
  visit: (site: Site) => void;
  send: (action: TradeAction) => void;
  stop: () => void;
  hero: () => number;
  loot: () => Loot;
  tile: () => Tile;
  notify: (text: string) => void;
  reduced: boolean;
}

const icons = { mining: 'pickaxe', leather: 'kit', fishing: 'rod', cooking: 'pot' };
const sections: Record<Site['kind'], Profession> = {
  ore: 'mining',
  bench: 'leather',
  fish: 'fishing',
  fire: 'cooking',
};
const choices = Object.keys(professions) as Profession[];
const button = (op: string, id: string, title: string, enabled = true) =>
  `<button type="button" data-${op}="${id}" ${enabled ? '' : 'disabled'}>${title}</button>`;
const clock = (until: number, now: number) => {
  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
};
const timer = (until: number, now: number) =>
  `<time data-until="${until}">${clock(until, now)}</time>`;

export class TradePanel {
  private readonly dialog = document.createElement('dialog');
  private readonly task = document.createElement('div');
  private readonly events = new AbortController();
  private readonly body: HTMLElement;
  private readonly status: HTMLElement;
  private tab: Profession = 'mining';
  private below = false;
  private view: TradeView = { busy: [], now: Date.now() };
  private repeat?: { site: Site; until: number };
  private nextUpdate = 0;
  private awaiting = false;

  constructor(private readonly controls: TradeControls) {
    const d = this.dialog;
    d.id = 'trade-panel';
    d.setAttribute('aria-labelledby', 'trade-title');
    d.innerHTML = `<div class="plaque">
      <div class="trade-heading"><h2 id="trade-title">Oficios</h2>
        <span id="trade-hero"></span>
        <button id="trade-close" aria-label="Cerrar oficios" title="Cerrar (Esc)">×</button></div>
      <div class="trade-tabs" aria-label="Profesiones">${choices
        .map((p) => button('profession', p, tradeIcon(icons[p]) + professions[p]))
        .join('')}</div>
      <div id="trade-body"></div><div id="trade-result" role="status"></div>
    </div>`;
    this.body = d.querySelector('#trade-body')!;
    this.status = d.querySelector('#trade-result')!;
    this.task.hidden = true;
    this.task.id = 'trade-job';
    this.task.className = 'plaque';
    this.task.setAttribute('aria-live', 'polite');
    document.body.append(d, this.task);

    d.onclick = (event) => {
      if (event.target === d) return this.close();
      const target = (event.target as HTMLElement).closest('button');
      if (!target) return;
      if (target.id === 'trade-close') return this.close();
      const { profession, visit, start, craft, eat } = target.dataset;
      if (profession) {
        this.tab = profession as Profession;
        this.status.textContent = '';
        this.refresh();
        this.body.scrollTop = 0;
      }
      if (visit) {
        const site = sites.find((s) => s.id === visit);
        if (!site) return;
        this.close();
        this.controls.visit(site);
      }
      if (start) this.request({ type: 'start', site: start });
      if (craft) {
        const recipe = recipes.find((r) => r.id === craft);
        if (recipe) this.request({ type: 'craft', recipe: recipe.id });
      }
      if (isFood(eat)) this.request({ type: 'eat', food: eat });
    };
    this.task.onclick = (event) => {
      const id = (event.target as HTMLElement).closest('button')?.id;
      if (id === 'trade-reel' && this.view.job?.phase === 'bite') this.request({ type: 'reel' });
      if (id === 'trade-cancel') this.request({ type: 'cancel' });
      if (id === 'trade-repeat' && this.repeat)
        this.request({ type: 'start', site: this.repeat.site.id });
    };

    // Keep native activation, scrolling and focus. Do not leak keys to gameplay.
    window.addEventListener(
      'keydown',
      (e) => {
        if (d.open) {
          e.stopImmediatePropagation();
          if (e.code === 'Escape' || (e.code === 'KeyO' && !e.repeat)) {
            e.preventDefault();
            this.close();
          }
        } else if (
          e.target instanceof Node &&
          this.task.contains(e.target) &&
          ['Enter', 'Space'].includes(e.code)
        ) {
          e.stopImmediatePropagation();
        }
      },
      { signal: this.events.signal, capture: true },
    );
  }

  get visible() {
    return this.dialog.open;
  }

  private get skills() {
    return this.controls.loot().skills[this.controls.hero()];
  }
  private get pack() {
    return this.controls.loot().packs[this.controls.hero()];
  }
  private get now() {
    return this.view.now + performance.now() - this.received;
  }
  private received = performance.now();

  private request(action: TradeAction) {
    if (this.awaiting) return;
    this.awaiting = true;
    this.dialog.setAttribute('aria-busy', 'true');
    if (this.visible) this.status.textContent = 'En curso…';
    this.controls.send(action);
  }

  say(text: string) {
    this.awaiting = false;
    this.dialog.removeAttribute('aria-busy');
    if (this.visible) this.status.textContent = text;
    else this.controls.notify(text);
  }

  private near(s: Site) {
    return inReach(s, { tile: this.controls.tile(), below: this.below });
  }

  open(below: boolean, site?: Site) {
    if (site && this.view.job?.site === site.id) {
      if (this.view.job.phase === 'bite') this.request({ type: 'reel' });
      return;
    }
    this.controls.stop();
    this.below = below;
    this.repeat = undefined;
    this.tab = site ? sections[site.kind] : 'mining';
    this.dialog.querySelector('#trade-hero')!.textContent = heroes[this.controls.hero()];
    this.status.textContent = '';
    if (!this.visible) this.dialog.showModal();
    this.refresh();
    this.body.scrollTop = 0;
    const first =
      this.dialog.querySelector<HTMLButtonElement>(
        '#trade-body button[data-start]:enabled, #trade-body button[data-craft]:enabled',
      ) ?? this.dialog.querySelector<HTMLButtonElement>('.trade-tabs [aria-pressed="true"]')!;
    first.focus({ preventScroll: true });
    if (this.view.job) this.body.prepend(this.task);
    else this.task.hidden = true;
  }

  close() {
    if (this.dialog.open) this.dialog.close();
    if (this.task.parentElement !== document.body) document.body.append(this.task);
    this.repeat = undefined;
    if (!this.view.job) this.task.hidden = true;
  }

  private location(site: Site) {
    return (site.below ? 'Cavernas' : 'Superficie') + ' · ' + site.tile.x + ', ' + site.tile.y;
  }

  private route(site: Site) {
    return button('visit', site.id, 'Ir allí');
  }

  private gathering(skills: typeof this.skills, now: number) {
    const mine = this.tab === 'mining';
    const info = mine
      ? 'Pico básico · Mantente quieto durante ' + (MINING_MS / 1000).toLocaleString('es') + ' s.'
      : 'Caña ' +
        (skills.hook ? 'con anzuelo de cobre' : 'básica') +
        ' · Recoge en ' +
        (skills.hook ? HOOK_MS : BITE_MS) / 1000 +
        ' s cuando pique.';
    const locations = sites.filter((s) => s.kind === (mine ? 'ore' : 'fish'));
    const rows = locations
      .sort((a, b) => Number(this.near(b)) - Number(this.near(a)))
      .map((s) => {
        const here = this.near(s);
        const count = charges(this.controls.loot(), s, now);
        const locked = s.ore === 'iron' && skills.xp.mining < OFFICIAL_XP;
        const busy = this.view.busy.includes(s.id);
        const exhausted = mine && !count;
        const action = busy
          ? '<small>En uso</small>'
          : exhausted
            ? '<small>Regresa en ' + timer(this.controls.loot().veins[s.id].until, now) + '</small>'
            : locked
              ? '<small>Requiere Oficial</small>'
              : here
                ? button('start', s.id, mine ? 'Picar' : 'Lanzar', !this.view.job)
                : this.route(s);
        const detail = mine
          ? goods[s.ore!].name + ' · ' + count + '/2'
          : 'Puesto ' + (s.id.endsWith('2') ? 2 : 1);
        return `<div class="trade-row${here ? ' nearby' : ''}">${tradeIcon(s.ore ?? 'trout')}
        <div><strong>${s.name}</strong><span>${detail} · ${this.location(s)}</span></div>${action}</div>`;
      });
    return `<p>${info}</p>${rows.join('')}<p>${
      mine
        ? 'Con dos piezas de cobre puedes hacer un anzuelo en el banco de Bran.'
        : 'Lleva tus truchas a la fogata del campamento.'
    }</p>`;
  }

  private recipe(recipe: Recipe, here: boolean) {
    const hook = recipe.id === 'hook' && this.skills.hook;
    let ready = true;
    const requirements = Object.entries(recipe.ingredients).map(([id, amount]) => {
      const item = id as Item;
      const n = countItem(this.pack, item);
      if (n < amount) ready = false;
      const name = goods[item].name
        .replace(' de dragón magno', ' del Magno')
        .replace(' de dragón', '');
      return `<span class="${n >= amount ? 'met' : 'missing'}">${tradeIcon(item)}${name} ${n}/${amount}</span>`;
    });
    const food = isFood(recipe.id) ? countItem(this.pack, recipe.id) : 0;
    return `<div class="trade-row">${tradeIcon(recipe.id)}
      <div><strong>${recipe.name}${recipe.count > 1 ? ' ×' + recipe.count : ''}</strong>
        <span>${recipe.description}</span>
        ${hook ? '' : '<div class="trade-requires">' + requirements.join('') + '</div>'}</div>
      <div class="trade-actions">${
        hook
          ? '<small>Equipado</small>'
          : here
            ? button(
                'craft',
                recipe.id,
                recipe.site === 'fire' ? 'Cocinar' : 'Fabricar',
                ready && !this.view.job,
              )
            : ''
      }
        ${food ? button('eat', recipe.id, 'Comer (' + food + ')', !this.view.job) : ''}</div></div>`;
  }

  private workbench() {
    const cooking = this.tab === 'cooking';
    const site = sites.find((s) => s.kind === (cooking ? 'fire' : 'bench'))!;
    const here = this.near(site);
    return (
      `<div class="trade-workbench"><span><strong>${site.name}</strong> · ${this.location(site)}</span>${here ? '' : this.route(site)}</div>` +
      recipes
        .filter((r) => r.site === site.kind)
        .map((r) => this.recipe(r, here))
        .join('') +
      (cooking
        ? '<p>Comer reemplaza la comida activa. Comparte una ración dejándola en el suelo.</p>'
        : '<p>Usa el cuchillo de desuello en los dragones para conseguir cuero y escamas.</p>')
    );
  }

  refresh() {
    if (!this.visible) return;
    const now = this.now;
    const { xp, meal } = this.skills;
    const level = xp[this.tab];
    const goal = level < OFFICIAL_XP ? OFFICIAL_XP : MASTER_XP;
    for (const b of this.dialog.querySelectorAll<HTMLButtonElement>('[data-profession]')) {
      b.setAttribute('aria-pressed', String(this.tab === b.dataset.profession));
    }
    const previous = this.body.querySelectorAll('button');
    const focused = Array.from(previous).findIndex((b) => b === document.activeElement);
    this.body.innerHTML =
      `<div class="trade-rank"><strong>${rank(level)}</strong>
      <progress aria-label="Experiencia de ${professions[this.tab]}" max="${goal}" value="${level}"></progress>
      ${level}${level < MASTER_XP ? ' / ' + goal : ''} XP</div>` +
      (this.tab === 'mining' || this.tab === 'fishing'
        ? this.gathering(this.skills, now)
        : this.workbench()) +
      (meal && meal.until > now
        ? '<p class="trade-meal">' +
          tradeIcon(meal.id) +
          goods[meal.id].name +
          ' · ' +
          timer(meal.until, now) +
          '</p>'
        : '');
    if (this.view.job) this.body.prepend(this.task);
    if (focused >= 0) this.body.querySelectorAll('button')[focused]?.focus({ preventScroll: true });
  }

  sync(view: TradeView, message?: string) {
    const prev = this.view.job;
    this.view = view;
    this.received = performance.now();
    this.awaiting = false;
    this.dialog.removeAttribute('aria-busy');
    const { job } = view;
    if (job && !prev) this.close();
    if (job && (!prev || prev.phase !== job.phase || prev.site !== job.site)) {
      const mine = job.phase === 'mining';
      const bite = job.phase === 'bite';
      this.repeat = undefined;
      this.task.hidden = false;
      this.task.dataset.phase = job.phase;
      this.task.innerHTML = `${tradeIcon(mine ? 'pickaxe' : 'rod')}
        <div><strong>${mine ? 'Extrayendo…' : bite ? '¡Picó!' : 'Esperando…'}</strong>
          <div class="trade-gauge"><i></i></div></div>
        ${mine ? '' : '<button id="trade-reel" ' + (bite ? '' : 'disabled') + '>Recoger</button>'}
        <button id="trade-cancel" aria-label="Cancelar acción" title="Cancelar">×</button>`;
      if (bite)
        this.task.querySelector<HTMLButtonElement>('#trade-reel')!.focus({ preventScroll: true });
      this.nextUpdate = 0;
    } else if (prev && !job) {
      const s = sites.find((s) => s.id === prev.site)!;
      const mine = s.kind === 'ore';
      this.task.hidden = true;
      if (
        !this.visible &&
        this.near(s) &&
        (!mine || charges(this.controls.loot(), s, this.now) > 0)
      ) {
        this.repeat = { site: s, until: this.now + 5000 };
        this.task.hidden = false;
        this.task.dataset.phase = 'repeat';
        this.task.innerHTML =
          '<button id="trade-repeat">' +
          tradeIcon(mine ? 'pickaxe' : 'rod') +
          (mine ? 'Volver a picar' : 'Lanzar otra vez') +
          '</button>';
      }
    }
    this.refresh();
    if (message && job?.phase !== 'bite') this.say(message);
  }

  update(time: number) {
    if (time < this.nextUpdate || (!this.visible && this.task.hidden)) return;
    const now = this.now;
    const job = this.view.job;
    this.nextUpdate = time + (job ? 50 : 250);
    if (this.repeat && (this.repeat.until < now || !this.near(this.repeat.site))) this.close();
    if (this.visible) {
      for (const element of this.body.querySelectorAll('time')) {
        const until = Number(element.dataset.until);
        if (until <= now) return this.refresh();
        const t = clock(until, now);
        if (t !== element.textContent) element.textContent = t;
      }
    }
    if (!job || !job.until) return;
    const mining = job.phase === 'mining';
    const duration = mining ? MINING_MS : this.skills.hook ? HOOK_MS : BITE_MS;
    const remaining = Math.max(0, Math.min(1, (job.until - now) / duration));
    const gauge = this.task.querySelector<HTMLElement>('.trade-gauge i')!;
    gauge.style.transform = 'scaleX(' + (mining ? 1 - remaining : remaining) + ')';
  }

  dispose() {
    this.close();
    this.events.abort();
    this.dialog.remove();
    this.task.remove();
  }
}
