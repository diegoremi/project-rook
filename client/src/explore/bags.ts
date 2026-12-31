import { Loot, goods, move, takeAll, type Item, type Knife, type Pack, type Stack } from './loot';
import type { Tile } from './motion';
import './bags.css';

const KEY = 'project-rook.explore.loot.v1';
type Side = 'pack' | 'loot';
type Pick = { pack: Pack; slot: number; item: Stack; count: number };
const heroes = ['Guerrero', 'Sacerdote', 'Mago', 'Arquera'];

function icon(item: Item) {
  const frame = goods[item].frame;
  const column = ((frame % 4) * 100) / 3;
  const row = (Math.floor(frame / 4) * 100) / 3;
  return `<i aria-hidden="true" class="bag-art" style="background-position:${column}% ${row}%"></i>`;
}

function command(action: string, label: string, path: string) {
  return `<button type="button" class="bag-command" data-act="${action}" title="${label}" aria-label="${label}">
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg></button>`;
}

function loadLoot() {
  try {
    return new Loot(localStorage.getItem(KEY));
  } catch {
    return new Loot();
  }
}

export class Bags {
  private readonly loot = loadLoot();
  private markers = this.loot.corpses;
  private readonly root = document.createElement('div');
  private readonly events = new AbortController();
  private hero = 0;
  private path: Pack[] = [];
  private corpse: number | null = null;
  private folded = { pack: false, loot: false };
  private manual = false;
  private selected?: Pick;
  private dragged?: Pick;
  private warned = false;

  constructor(private readonly notify: (message: string) => void) {
    this.root.className = 'inventory-windows';
    document.body.append(this.root);
    this.root.onclick = (e) => this.click(e);
    this.root.oncontextmenu = (e) => {
      e.preventDefault();
      const item = this.pick(e.target);
      if (item) this.choose(item);
    };
    this.root.ondragstart = (e) => {
      const pick = this.pick(e.target);
      if (!pick || !e.dataTransfer) return e.preventDefault();
      this.dragged = this.selected?.item === pick.item ? { ...this.selected } : pick;
      if (e.shiftKey) this.dragged.count = Math.ceil(pick.count / 2);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', goods[pick.item.id].name);
    };
    this.root.ondragover = (e) => {
      if (!this.dragged) return;
      e.preventDefault();
      const cell = (e.target as Element).closest('.bag-cell,[data-act="back"]');
      if (cell?.classList.contains('over')) return;
      this.root.querySelector('.over')?.classList.remove('over');
      cell?.classList.add('over');
    };
    this.root.ondragend = () => {
      this.dragged = undefined;
      this.root.querySelector('.over')?.classList.remove('over');
    };
    this.root.ondrop = (e) => {
      e.preventDefault();
      if (!this.dragged) return;
      const element = e.target as HTMLElement;
      const slot = element.closest<HTMLElement>('[data-slot]')?.dataset.slot;
      const target = element.closest('[data-act="back"]') ? this.path.at(-2) : this.side(element);
      if (target)
        this.transfer(this.dragged, target, slot === undefined ? undefined : Number(slot));
    };
    window.addEventListener(
      'keydown',
      (event) => {
        if (!this.opened || document.querySelector('dialog[open]')) return;
        if (event.code === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (this.selected || this.manual) this.resetMode();
          else this.close();
        } else if (
          event.target instanceof Node &&
          this.root.contains(event.target) &&
          (event.code === 'Space' || event.target instanceof HTMLInputElement)
        ) {
          // Keep the native slider and button controls independent from combat shortcuts.
          event.stopPropagation();
        }
      },
      { capture: true, signal: this.events.signal },
    );
  }

  get opened() {
    return this.path.length > 0;
  }
  get searching() {
    return this.corpse;
  }
  private get current() {
    return this.path[this.path.length - 1];
  }
  private get body() {
    return this.corpse === null ? null : this.loot.bodies[this.corpse];
  }

  get corpses() {
    return this.markers;
  }

  hasCorpse(id: number) {
    return this.loot.hasCorpse(id);
  }

  looted(id: number) {
    return this.loot.looted(id);
  }

  select(index: number) {
    if (!this.loot.packs[index] || index === this.hero) return;
    this.hero = index;
    this.corpse = null;
    this.path = this.opened ? [this.loot.packs[index]] : [];
    this.resetMode();
  }

  drop(source: number, tile?: Tile): number {
    const id = this.loot.drop(source, Math.random, tile);
    if (this.corpse !== null && !this.body) this.leaveCorpse();
    this.save(false);
    return id;
  }

  openCorpse(id: number) {
    if (!this.hasCorpse(id)) return;
    if (!this.opened) this.path = [this.loot.packs[this.hero]];
    this.corpse = id;
    this.folded = { pack: false, loot: false };
    this.resetMode();
  }

  leaveCorpse() {
    if (this.corpse === null) return;
    this.corpse = null;
    this.resetMode();
  }

  toggle() {
    if (this.opened) return this.close();
    this.path = [this.loot.packs[this.hero]];
    this.folded.pack = false;
    this.render();
  }

  close() {
    this.corpse = null;
    this.path = [];
    this.resetMode();
  }

  dispose() {
    this.events.abort();
    this.root.remove();
  }

  private resetMode() {
    this.selected = this.dragged = undefined;
    this.manual = false;
    this.render();
  }

  private save(refresh = true) {
    this.markers = this.loot.corpses;
    try {
      localStorage.setItem(KEY, this.loot.serialize());
    } catch {
      if (!this.warned) this.notify('Tu navegador solo conservará el botín durante esta partida.');
      this.warned = true;
    }
    if (refresh) this.resetMode();
  }

  private side(element: Element): Pack | undefined {
    const side = element.closest<HTMLElement>('[data-side]')?.dataset.side;
    if (side === 'pack') return this.current;
    if (side === 'loot') return this.body?.items;
  }

  private pick(target: EventTarget | null): Pick | undefined {
    const element = (target as Element).closest<HTMLElement>('[data-slot]');
    if (!element) return;
    const pack = this.side(element);
    const slot = Number(element.dataset.slot);
    const item = pack?.[slot];
    if (pack && item) return { pack, slot, item, count: item.count };
  }

  private choose(pick: Pick) {
    this.selected = pick;
    this.folded.pack = false;
    this.render();
  }

  private transfer(pick: Pick, to: Pack, dest?: number) {
    const { pack, slot, item, count } = pick;
    if (pack[slot] !== item) return this.resetMode();
    const moved = move(pack, slot, to, dest, count);
    if (moved === count) this.notify(goods[item.id].name + (moved > 1 ? ' × ' + moved : ''));
    else if (moved) this.notify('Sin espacio. Quedan ' + (count - moved) + ' en el origen.');
    else this.notify('No cabe aquí. Elige otra casilla o bolsa.');
    this.save();
  }

  private harvest(tool: Knife) {
    if (this.corpse === null) return;
    const error = this.loot.harvest(this.corpse, this.hero, tool);
    if (error) return this.notify(error);
    this.notify(
      tool === 'skin' ? 'Escamas y cuero añadidos al botín.' : 'Jamón de dragón añadido al botín.',
    );
    this.save();
  }

  private click(event: MouseEvent) {
    const button = (event.target as Element).closest('button');
    if (!button) return;
    const pack = this.side(button);
    if (!pack) return;
    const action = button.dataset.act;
    const side = pack === this.current ? 'pack' : 'loot';
    switch (action) {
      case 'close':
        return side === 'pack' ? this.close() : this.leaveCorpse();
      case 'fold':
        this.folded[side] = !this.folded[side];
        return this.render();
      case 'back': {
        const parent = this.path.at(-2);
        if (!parent) return;
        if (this.selected) return this.transfer(this.selected, parent);
        this.path.pop();
        return this.resetMode();
      }
      case 'manual':
        if (this.selected || this.manual) return this.resetMode();
        this.manual = true;
        return this.render();
      case 'skin':
      case 'carve':
        return this.harvest(action);
      case 'take':
        if (this.body) {
          const count = takeAll(this.body.items, this.current);
          const full = this.body.items.some(Boolean);
          this.notify(
            full
              ? 'Falta espacio. Abre otra bolsa para recoger el resto.'
              : count === 1
                ? 'Objeto recogido.'
                : 'Botín recogido.',
          );
          this.save();
        }
        return;
    }
    if (button.dataset.slot === undefined) return;
    const slot = Number(button.dataset.slot);
    const pick = this.pick(button);
    if (this.selected) {
      if (this.selected.item === pick?.item) return this.resetMode();
      return this.transfer(this.selected, pack, slot);
    }
    if (!pick) return;
    if (event.shiftKey || this.manual) return this.choose(pick);
    if (side === 'loot') return this.transfer(pick, this.current);
    const { id, inside } = pick.item;
    if (inside) {
      this.path.push(inside);
      return this.resetMode();
    }
    if (this.body) {
      if (id === 'skin' || id === 'carve') return this.harvest(id);
      return this.transfer(pick, this.body.items);
    }
    this.choose(pick);
  }

  private cells(pack: Pack) {
    return pack
      .map((item, i) => {
        const selected = this.selected && item === this.selected.item;
        const name = item ? goods[item.id].name : 'Casilla vacía';
        const amount = item?.inside
          ? item.inside.filter(Boolean).length + '/' + item.inside.length
          : item && item.count > 1
            ? String(item.count)
            : '';
        const tip = name + (amount ? ' · ' + amount : '');
        return `<button type="button" draggable="${!!item}" data-slot="${i}" class="bag-cell"
        aria-pressed="${!!selected}" aria-label="${tip}" title="${tip}">
        ${item ? icon(item.id) : ''}${amount ? '<b>' + amount + '</b>' : ''}
      </button>`;
      })
      .join('');
  }

  private tools() {
    const body = this.body!;
    const action = (id: Knife, title: string, result: string) => {
      const remaining = body[id];
      const detail = remaining ? result : 'Completado';
      return `<button type="button" class="bag-knife" data-act="${id}" title="${goods[id].name}" ${remaining ? '' : 'disabled'}>
        ${icon(id)}<span>${title}${remaining > 1 ? ' × ' + remaining : ''}<small>${detail}</small></span>
      </button>`;
    };
    const hasItems = body.items.some(Boolean);
    return `<div class="bag-actions">
      ${action('skin', 'Desollar', 'Escamas y cuero')}
      ${action('carve', 'Cortar carne', 'Jamón de dragón')}
      <button type="button" class="bag-take" data-act="take" ${hasItems ? '' : 'disabled'}>
        ${hasItems ? 'Recoger todo' : 'Sin objetos'}
      </button>
    </div>`;
  }

  private controls() {
    const pick = this.selected;
    const hint = pick
      ? 'Elige dónde colocar el objeto'
      : this.manual
        ? 'Elige un objeto para moverlo'
        : this.body
          ? 'Toca para transferir o arrastra'
          : 'Toca un objeto o arrástralo';
    const count = pick && pick.item.count > 1;
    return `<div class="bag-controls">
      ${pick ? '<strong>' + goods[pick.item.id].name + '</strong>' : ''}
      ${
        count
          ? `<label><input type="range" min="1" max="${pick.item.count}" value="${pick.count}" aria-label="Cantidad a mover">
        <output>× ${pick.count}</output></label>`
          : ''
      }
      <span>${hint}</span>
      <button type="button" data-act="manual">${pick || this.manual ? 'Cancelar' : 'Mover o dividir'}</button>
    </div>`;
  }

  private panel(side: Side, pack: Pack) {
    const body = side === 'loot';
    const hidden = this.folded[side];
    const nested = !body && this.path.length > 1;
    const magno = this.body?.source === 1;
    const title = body ? (magno ? 'Dragón magno' : 'Dragón') : nested ? 'Bolsa' : 'Mochila';
    const used = pack.filter(Boolean).length;
    const meta = body
      ? 'Botín'
      : (nested ? 'Nivel ' + this.path.length : heroes[this.hero]) +
        ' · ' +
        used +
        '/' +
        pack.length;
    const left = nested
      ? command('back', 'Volver al contenedor anterior', 'M10 3L5 8l5 5')
      : icon(body ? (magno ? 'redScales' : 'scales') : 'pack');
    return `<aside data-side="${side}" class="bag-window plaque" aria-label="${title}">
      <div class="bag-head">
        ${left}<div>${title}<small>${meta}</small></div>
        ${command('fold', hidden ? 'Expandir' : 'Contraer', hidden ? 'M3 8h10M8 3v10' : 'M3 8h10')}
        ${command('close', 'Cerrar ' + title.toLowerCase(), 'M3 3l10 10M3 13L13 3')}
      </div>
      ${
        hidden
          ? ''
          : `<div class="bag-content">
        <div class="bag-grid">${this.cells(pack)}</div>
        ${body ? this.tools() : this.controls()}
      </div>`
      }
    </aside>`;
  }

  private render() {
    this.dragged = undefined;
    if (!this.opened) return this.root.replaceChildren();
    const content = this.body ? this.panel('loot', this.body.items) : '';
    this.root.innerHTML = content + this.panel('pack', this.current);
    const range = this.root.querySelector('input');
    if (range)
      range.oninput = () => {
        if (!this.selected) return;
        this.selected.count = range.valueAsNumber;
        this.root.querySelector('output')!.textContent = '× ' + range.value;
      };
  }
}
