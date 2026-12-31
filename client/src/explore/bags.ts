import { goods, type Knife, type Pack, type Stack } from './loot';
import { gear, heroes, slotNames, slots } from './equipment';
import { container, type Container, type Action } from './inventory-actions';
import { InventoryStore, type Result } from './inventory-store';
import { cell, classes, command, details, icon, paperDoll } from './item-view';
import { lairs } from './havenreach';
import type { Tile } from './motion';
import './bags.css';

type Side = 'pack' | 'loot';
type Pick = { from: Container; slot: number; item: Stack; count: number };

export class Bags {
  private markers;
  private readonly root = document.createElement('div');
  private readonly events = new AbortController();
  private hero = 0;
  private openedPanel = false;
  private storage: 'pack' | 'stash' = 'pack';
  private path: number[] = [];
  private corpse: number | null = null;
  private folded = { pack: false, loot: false };
  private manual = false;
  private selected?: Pick;
  private dragged?: Pick;
  private busy = false;
  private readonly queued: Action[] = [];
  private get loot() {
    return this.store.loot;
  }
  get stats() {
    return this.loot.stats(this.hero);
  }
  get opened() {
    return this.openedPanel;
  }
  get searching() {
    return this.corpse;
  }
  get corpses() {
    return this.markers;
  }
  get equipped(): Container {
    return { side: 'gear', id: this.hero };
  }
  private get body() {
    return this.corpse === null ? null : this.loot.bodies[this.corpse];
  }
  private get bag(): Container {
    return { side: this.storage, id: this.storage === 'stash' ? 0 : this.hero, path: this.path };
  }
  private get current() {
    return container(this.loot, this.bag)!;
  }
  hasCorpse(id: number) {
    return this.loot.hasCorpse(id);
  }
  looted(id: number) {
    return this.loot.looted(id);
  }

  constructor(
    private readonly notify: (message: string) => void,
    private readonly store = new InventoryStore(),
    private readonly changed: () => void = () => {},
  ) {
    this.markers = this.loot.corpses;
    this.root.className = 'inventory-windows';
    document.body.append(this.root);
    this.root.onclick = (e) => this.click(e);
    this.root.oncontextmenu = (e) => {
      e.preventDefault();
      const pick = this.pick(e.target);
      if (pick) this.choose(pick);
    };
    this.root.onpointerover = (e) => {
      if (e.pointerType === 'touch' || this.selected) return;
      this.inspect(e.target);
    };
    this.root.addEventListener('focusin', (e) => this.inspect(e.target));
    this.root.onpointerleave = () => this.inspect(null);
    this.root.ondragstart = (e) => {
      const pick = this.pick(e.target);
      if (!pick || !e.dataTransfer || this.busy) return e.preventDefault();
      this.dragged = this.selected?.item === pick.item ? { ...this.selected } : pick;
      if (e.shiftKey) this.dragged.count = Math.ceil(pick.count / 2);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', goods[pick.item.id].name);
    };
    this.root.ondragover = (e) => {
      if (!this.dragged) return;
      e.preventDefault();
      const cell = (e.target as Element).closest('.bag-cell,[data-act="back"],[data-storage]');
      if (cell?.classList.contains('over')) return;
      this.root.querySelector('.over')?.classList.remove('over');
      cell?.classList.add('over');
    };
    this.root.ondragend = () => this.endDrag();
    this.root.ondrop = (e) => {
      if (!this.dragged) return;
      e.preventDefault();
      const element = e.target as HTMLElement;
      const pick = this.dragged;
      this.endDrag();
      const slot = element.closest<HTMLElement>('[data-slot]')?.dataset.slot;
      const to = element.closest('[data-act="back"]')
        ? { ...this.bag, path: this.path.slice(0, -1) }
        : this.side(element);
      if (to) this.transfer(pick, to, slot === undefined ? undefined : Number(slot));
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
          event.stopPropagation();
        }
      },
      { capture: true, signal: this.events.signal },
    );
    if (store.hosted)
      window.addEventListener(
        'focus',
        () => {
          if (!this.busy)
            void store
              .refresh()
              .then((changed) => {
                if (changed && !this.events.signal.aborted) this.sync();
              })
              .catch(() => this.notify('No se pudo actualizar la mochila.'));
        },
        { signal: this.events.signal },
      );
  }
  private endDrag() {
    this.dragged = undefined;
    this.root.querySelector('.over')?.classList.remove('over');
  }

  select(index: number) {
    if (!this.loot.packs[index] || index === this.hero) return;
    this.hero = index;
    this.corpse = null;
    this.path = [];
    this.changed();
    this.resetMode();
  }
  drop(source: number, tile: Tile = lairs[source]): number {
    const id = this.loot.nextBody(source);
    this.run({ type: 'drop', source, tile });
    return id;
  }
  openCorpse(id: number) {
    if (!this.hasCorpse(id)) return;
    if (!this.opened) this.storage = 'pack';
    this.openedPanel = true;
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
    this.openedPanel = true;
    this.storage = 'pack';
    this.folded.pack = false;
    this.render();
  }
  close() {
    this.corpse = null;
    this.path = [];
    this.openedPanel = false;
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
  private sync() {
    this.markers = this.loot.corpses;
    if (!this.body) this.corpse = null;
    if (!this.current) this.path = [];
    this.changed();
    this.resetMode();
  }
  private run(action: Action) {
    if (this.busy) {
      if (action.type === 'drop') this.queued.push(action);
      return;
    }
    const finish = (result: Result) => {
      if (this.events.signal.aborted) return;
      this.busy = false;
      this.root.removeAttribute('aria-busy');
      this.sync();
      if (result === 'conflict')
        this.notify('El inventario cambió en otra ventana. Se ha actualizado.');
      else if (result === 'invalid')
        this.notify('No se pudo mover. Revisa la casilla y el espacio disponible.');
      else if (result === 'temporary')
        this.notify('El botín solo se conservará durante esta partida.');
      else if (action.type === 'harvest')
        this.notify(
          action.tool === 'skin'
            ? 'Escamas y cuero añadidos al botín.'
            : 'Jamón de dragón añadido al botín.',
        );
      else if (action.type === 'take')
        this.notify(
          this.loot.bodies[action.body]?.items.some(Boolean)
            ? 'Sin espacio. El resto sigue en el cuerpo.'
            : 'Botín recogido.',
        );
      else if (action.type === 'move' && action.to.side === 'gear')
        this.notify('Equipado · ' + goods[action.item].name);
      const next = this.queued.shift();
      if (next) this.run(next);
    };
    const result = this.store.commit(action);
    if (typeof result === 'string') return finish(result);
    this.busy = true;
    this.root.setAttribute('aria-busy', 'true');
    void result.then(finish).catch(() => {
      this.busy = false;
      this.root.removeAttribute('aria-busy');
      // submit already retried this revision. Replaying a drop at a later
      // revision could create another corpse for the same kill.
      this.notify('Sin conexión. No se pudo confirmar el inventario.');
      const next = this.queued.shift();
      if (next) this.run(next);
    });
  }
  private side(element: Element): Container | undefined {
    const tab = element.closest<HTMLElement>('[data-storage]')?.dataset.storage;
    if (tab === 'pack' || tab === 'stash') return { side: tab, id: tab === 'pack' ? this.hero : 0 };
    switch (element.closest<HTMLElement>('[data-side]')?.dataset.side) {
      case 'gear':
        return this.equipped;
      case 'pack':
        return this.bag;
      case 'loot':
        if (this.corpse !== null) return { side: 'loot', id: this.corpse };
    }
  }
  private pick(target: EventTarget | null): Pick | undefined {
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLElement>('[data-slot]');
    if (!button) return;
    const from = this.side(button);
    const slot = Number(button.dataset.slot);
    const item = from && container(this.loot, from)?.[slot];
    if (from && item) return { from, slot, item, count: item.count };
  }
  private inspect(target: EventTarget | null) {
    const card = this.root.querySelector<HTMLElement>('.item-readout');
    if (!card || this.selected) return;
    const pick = this.pick(target);
    if (pick) card.innerHTML = details(pick.item, this.hero);
    card.hidden = !pick;
    if (pick && target instanceof Element)
      card.classList.toggle('is-loot', !!target.closest('[data-side="loot"]'));
  }
  private choose(pick: Pick) {
    this.selected = pick;
    this.folded.pack = false;
    this.render();
  }
  private transfer(pick: Pick, to: Container, dest?: number) {
    const { from, slot, item, count } = pick;
    if (container(this.loot, from)?.[slot] !== item) return this.resetMode();
    if (to.side === 'gear') {
      const piece = gear(item.id);
      if (!piece) return this.notify('Este objeto no se puede equipar.');
      if (!piece.classes.includes(this.hero)) return this.notify('Solo para ' + classes(item.id));
      if (dest !== undefined && piece.slot !== slots[dest])
        return this.notify('Usa la casilla de ' + slotNames[piece.slot].toLowerCase() + '.');
    }
    this.run({ type: 'move', from, slot, item: item.id, to, dest, count });
  }
  private harvest(tool: Knife) {
    if (this.corpse === null) return;
    this.run({ type: 'harvest', tool, hero: this.hero, body: this.corpse });
  }
  private click(event: MouseEvent) {
    const button = (event.target as Element).closest('button');
    if (!button) return;
    const to = this.side(button);
    if (!to) return;
    const side: Side = to.side === 'loot' ? 'loot' : 'pack';
    const act = button.dataset.act;
    if (this.busy && act !== 'close') return;
    const selected = this.selected;
    const tab = button.dataset.storage;
    if (tab === 'pack' || tab === 'stash') {
      this.storage = tab;
      this.path = [];
      this.resetMode();
      return;
    }
    switch (act) {
      case 'close':
        return side === 'pack' ? this.close() : this.leaveCorpse();
      case 'fold':
        this.folded[side] = !this.folded[side];
        return this.render();
      case 'back':
        if (selected) return this.transfer(selected, { ...this.bag, path: this.path.slice(0, -1) });
        this.path.pop();
        return this.resetMode();
      case 'manual':
        if (selected || this.manual) return this.resetMode();
        this.manual = true;
        return this.render();
      case 'skin':
      case 'carve':
        return this.harvest(act);
      case 'equip':
        if (selected) return this.transfer(selected, this.equipped);
        return;
      case 'share':
        if (selected)
          return this.transfer(
            selected,
            this.storage === 'pack' ? { side: 'stash', id: 0 } : { side: 'pack', id: this.hero },
          );
        return;
      case 'take':
        if (this.corpse !== null) this.run({ type: 'take', body: this.corpse, to: this.bag });
        return;
    }
    if (button.dataset.slot === undefined) return;
    const slot = Number(button.dataset.slot);
    const pick = this.pick(button);
    if (selected) {
      if (selected.item === pick?.item) return this.resetMode();
      return this.transfer(selected, to, slot);
    }
    if (!pick) return;
    if (event.shiftKey || this.manual) return this.choose(pick);
    if (to.side === 'loot' || to.side === 'gear') return this.transfer(pick, this.bag);
    const { id, inside } = pick.item;
    if (inside) {
      this.path = [...this.path, slot];
      return this.resetMode();
    }
    if (gear(id)) return this.choose(pick);
    if (this.body && this.corpse !== null) {
      if (id === 'skin' || id === 'carve') return this.harvest(id);
      return this.transfer(pick, { side: 'loot', id: this.corpse });
    }
    this.choose(pick);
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
    const piece = pick && gear(pick.item.id);
    const equip =
      piece && pick.from.side !== 'gear'
        ? `<button data-act="equip" ${piece.classes.includes(this.hero) ? '' : 'disabled'}>Equipar</button>`
        : '';
    const share = pick
      ? `<button data-act="share">${this.storage === 'pack' ? 'A la armería' : 'A la mochila'}</button>`
      : '';
    const hint = this.manual
      ? 'Elige un objeto para moverlo'
      : this.storage === 'stash'
        ? 'Compartida entre las cuatro clases'
        : 'Toca una pieza para equiparla';
    return `<div class="bag-controls">
      ${pick ? details(pick.item, this.hero) : '<span>' + hint + '</span>'}
      ${pick && pick.item.count > 1 ? `<label><input type="range" min="1" max="${pick.item.count}" value="${pick.count}" aria-label="Cantidad a mover"><output>× ${pick.count}</output></label>` : ''}
      <div class="item-commands">${equip}${share}<button type="button" data-act="manual">${pick || this.manual ? 'Cancelar' : 'Mover o dividir'}</button></div>
    </div>`;
  }
  private panel(side: Side, pack: Pack) {
    const body = side === 'loot';
    const hidden = this.folded[side];
    const nested = !body && !!this.path.length;
    const magno = this.body?.source === 1;
    const title = body ? (magno ? 'Dragón magno' : 'Dragón') : nested ? 'Bolsa' : 'Inventario';
    const used = pack.filter(Boolean).length;
    const meta = body
      ? 'Botín · ' + used
      : nested
        ? 'Nivel ' + (this.path.length + 1) + ' · ' + used + '/' + pack.length
        : heroes[this.hero];
    const left = nested
      ? command('back', 'Volver al contenedor anterior', 'M10 3L5 8l5 5')
      : icon(body ? (magno ? 'redScales' : 'scales') : 'pack');
    const tab = (id: 'pack' | 'stash', label: string) =>
      `<button data-storage="${id}" aria-pressed="${id === this.storage}">${label}${this.storage === id && !nested ? ' <small>' + used + '/' + pack.length + '</small>' : ''}</button>`;
    const selected = this.selected?.item;
    const cells = pack.map((item, i) => cell(item, i, this.hero, selected)).join('');
    return `<aside data-side="${side}" class="bag-window plaque" aria-label="${title}">
      <div class="bag-head">${left}<div>${title}<small>${meta}</small></div>
        ${command('fold', hidden ? 'Expandir' : 'Contraer', hidden ? 'M3 8h10M8 3v10' : 'M3 8h10')}
        ${command('close', 'Cerrar ' + title.toLowerCase(), 'M3 3l10 10M3 13L13 3')}
      </div>
      ${
        hidden
          ? ''
          : `<div class="bag-content">
        ${
          body
            ? ''
            : paperDoll(this.loot.equipped[this.hero], this.hero, this.stats, selected) +
              '<div class="bag-tabs">' +
              tab('pack', 'Mochila') +
              tab('stash', 'Armería') +
              '</div>'
        }
        <div class="bag-grid" data-grid="${body ? 'loot-' + this.corpse : [this.storage, this.hero, ...this.path].join('-')}">${cells}</div>
        ${body ? this.tools() : this.controls()}
      </div>`
      }
    </aside>`;
  }
  private render() {
    this.dragged = undefined;
    if (!this.opened) return this.root.replaceChildren();
    const scroll = new Map(
      Array.from(this.root.querySelectorAll<HTMLElement>('[data-grid]'), (e) => [
        e.dataset.grid,
        e.scrollTop,
      ]),
    );
    const content = this.body ? this.panel('loot', this.body.items) : '';
    this.root.innerHTML =
      content + this.panel('pack', this.current) + '<div class="item-readout" hidden></div>';
    this.root.querySelectorAll<HTMLElement>('[data-grid]').forEach((e) => {
      e.scrollTop = scroll.get(e.dataset.grid) ?? 0;
    });
    const range = this.root.querySelector('input');
    if (range)
      range.oninput = () => {
        if (!this.selected) return;
        this.selected.count = range.valueAsNumber;
        this.root.querySelector('output')!.textContent = '× ' + range.value;
      };
  }
}
