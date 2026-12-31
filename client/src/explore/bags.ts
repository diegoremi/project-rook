import { goods, type Knife, type Pack, type Stack } from './loot';
import { gear, heroes, slotNames, slots } from './equipment';
import { container, type Container, type Action } from './inventory-actions';
import { InventoryStore, type Result } from './inventory-store';
import { cell, classes, command, details, icon, paperDoll } from './item-view';
import { isFood, type Food } from './trades';
import { tradeIcon } from './trade-icons';
import { groundKey, type GroundRef } from './ground';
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
  private ground?: GroundRef;
  private dropping: 'pick' | 'pack' | null = null;
  private draggingPack = false;
  private folded = { pack: false, loot: false };
  private manual = false;
  private selected?: Pick;
  private dragged?: Pick;
  private busy = false;
  private refreshing = false;
  private pendingRefresh = false;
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
  get viewingGround() {
    return this.ground;
  }
  get placing() {
    return this.dropping !== null;
  }
  get dragging() {
    return this.draggingPack || !!this.dragged;
  }
  private get carrying() {
    return this.loot.packs[this.hero].length > 0;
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
    private readonly trades?: { open: () => void; eat: (food: Food) => void },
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
      if (
        (e.target as Element).closest('[data-act="place-pack"]') &&
        this.carrying &&
        !this.busy &&
        e.dataTransfer
      ) {
        this.draggingPack = true;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', goods.pack.name);
        return;
      }
      this.beginDrag(e, this.pick(e.target));
    };
    this.root.ondragenter = this.root.ondragover = (e) => {
      if (!this.dragged) return;
      e.preventDefault();
      const cell = (e.target as Element).closest('.bag-cell,[data-act="back"],[data-storage]');
      if (cell?.classList.contains('over')) return;
      this.root.querySelector('.over')?.classList.remove('over');
      cell?.classList.add('over');
    };
    window.addEventListener('dragend', () => this.endDrag(), { signal: this.events.signal });
    this.root.ondrop = (e) => {
      if (!this.dragged) return;
      e.preventDefault();
      const element = e.target as HTMLElement;
      const pick = this.dragged;
      this.endDrag();
      const slot = element.closest<HTMLElement>('[data-slot]')?.dataset.slot;
      let to = this.side(element);
      if (to && element.closest('[data-act="back"]')) to = { ...to, path: to.path?.slice(0, -1) };
      if (to) this.transfer(pick, to, slot === undefined ? undefined : Number(slot));
    };
    window.addEventListener(
      'keydown',
      (event) => {
        if (!this.opened || document.querySelector('dialog[open]')) return;
        if (event.code === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (this.selected || this.manual || this.placing) this.resetMode();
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
    const refresh = () => void this.refresh();
    store.watch(refresh, this.events.signal);
    window.addEventListener('focus', refresh, { signal: this.events.signal });
  }

  private async refresh() {
    if (this.events.signal.aborted) return;
    if (this.busy || this.refreshing) {
      this.pendingRefresh = true;
      return;
    }
    this.pendingRefresh = false;
    this.refreshing = true;
    try {
      const changed = await this.store.refresh();
      if (changed && !this.busy && !this.events.signal.aborted) this.sync();
    } catch {
      if (!this.events.signal.aborted) this.notify('No se pudo actualizar la mochila.');
    } finally {
      this.refreshing = false;
      if (this.pendingRefresh && !this.busy) void this.refresh();
    }
  }

  private afterCommit() {
    const next = this.queued.shift();
    if (next) this.run(next);
    else if (this.pendingRefresh) void this.refresh();
  }
  private beginDrag(e: DragEvent, pick?: Pick) {
    if (!pick || !e.dataTransfer || this.busy || this.placing) return e.preventDefault();
    this.dragged = this.selected?.item === pick.item ? { ...this.selected } : pick;
    if (e.shiftKey) this.dragged.count = Math.ceil(pick.item.count / 2);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', goods[pick.item.id].name);
  }

  private endDrag() {
    this.draggingPack = false;
    this.dragged = undefined;
    this.root.querySelector('.over')?.classList.remove('over');
  }

  private top(ref: GroundRef): Pick | undefined {
    const items = container(this.loot, ref);
    if (!items) return;
    for (let slot = items.length - 1; slot >= 0; slot--) {
      const item = items[slot];
      if (item) return { from: ref, slot, item, count: item.count };
    }
  }

  dragGround(event: DragEvent, ref: GroundRef) {
    this.beginDrag(event, this.top(ref));
  }
  dragToPack() {
    const pick = this.dragged;
    this.endDrag();
    if (pick) this.transfer(pick, { side: 'pack', id: this.hero });
  }
  place(ref: GroundRef) {
    if (this.busy) return;
    const pack = this.draggingPack || this.dropping === 'pack';
    const pick = this.dragged ?? (this.dropping === 'pick' ? this.selected : undefined);
    this.endDrag();
    if (pack) this.run({ type: 'placePack', hero: this.hero, to: ref });
    else if (pick) this.transfer(pick, ref);
  }
  openGround(ref: GroundRef, inspect = false) {
    if (this.busy) return;
    const pick = this.top(ref);
    const items = container(this.loot, ref);
    if (!pick || !items) return;
    const single = items.filter(Boolean).length === 1;
    if (!inspect && single && !pick.item.inside && this.carrying && !this.manual)
      return this.transfer(pick, { side: 'pack', id: this.hero });
    this.corpse = null;
    this.ground = !inspect && single && pick.item.inside ? { ...ref, path: [pick.slot] } : ref;
    if (!this.opened) this.storage = this.carrying ? 'pack' : 'stash';
    this.openedPanel = true;
    this.folded = { pack: false, loot: false };
    this.resetMode();
  }
  leaveGround() {
    if (!this.ground) return;
    this.ground = undefined;
    this.resetMode();
  }

  select(index: number) {
    if (!this.loot.packs[index] || index === this.hero) return;
    this.hero = index;
    this.ground = undefined;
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
    this.ground = undefined;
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
    this.ground = undefined;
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
    this.dropping = null;
    this.draggingPack = false;
    this.manual = false;
    this.render();
  }
  sync() {
    this.markers = this.loot.corpses;
    if (!this.body) this.corpse = null;
    if (!this.current) this.path = [];
    if (this.ground && !container(this.loot, this.ground)) {
      const root = { ...this.ground, path: [] };
      this.ground = this.top(root) ? root : undefined;
    }
    if (this.ground && !this.top({ ...this.ground, path: [] })) this.ground = undefined;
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
      if (
        result === 'ok' &&
        action.type === 'move' &&
        action.item === 'pack' &&
        action.to.side === 'pack' &&
        this.hero === action.to.id
      ) {
        this.storage = 'pack';
        this.path = [];
      }
      this.sync();
      if (result === 'conflict')
        this.notify('El inventario cambió en otra ventana. Se ha actualizado.');
      else if (result === 'invalid')
        this.notify('No se pudo mover. Revisa la casilla y el espacio disponible.');
      else if (result === 'temporary')
        this.notify('El botín solo se conservará durante esta partida.');
      else if (action.type === 'placePack')
        this.notify('Mochila en el suelo. Tócala para abrirla.');
      else if (action.type === 'gather')
        this.notify(this.top(action.from) ? 'Quedan objetos en el suelo.' : 'Objetos recogidos.');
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
      else if (action.type === 'move' && action.to.side === 'ground')
        this.notify(
          goods[action.item].name + (action.to.path?.length ? ' · Guardado' : ' · En el suelo'),
        );
      else if (action.type === 'move' && action.from.side === 'ground')
        this.notify('Recogido · ' + goods[action.item].name);
      this.afterCommit();
    };
    const result = this.store.commit(action);
    if (typeof result === 'string') return finish(result);
    this.busy = true;
    this.root.setAttribute('aria-busy', 'true');
    void result.then(finish).catch(() => {
      if (this.events.signal.aborted) return;
      this.busy = false;
      this.root.removeAttribute('aria-busy');
      this.sync();
      // submit already retried this revision. Replaying a drop at a later
      // revision could create another corpse for the same kill.
      this.notify('Sin conexión. No se pudo confirmar el inventario.');
      this.afterCommit();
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
        if (this.ground) return this.ground;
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
    // The command bar is below the grid on short landscape displays.
    if (isFood(pick.item.id))
      this.root.querySelector('[data-act="eat"]')?.scrollIntoView?.({ block: 'nearest' });
  }
  private transfer(pick: Pick, to: Container, dest?: number) {
    const { from, slot, item, count } = pick;
    if (container(this.loot, from)?.[slot] !== item) return this.resetMode();
    if (item.id === 'pack' && to.side !== 'ground') {
      if (this.carrying) return this.notify('Ya llevas una mochila. Deja la tuya primero.');
      to = { side: 'pack', id: this.hero };
      dest = undefined;
    } else if (to.side === 'pack' && !this.carrying) {
      return this.notify('Recupera una mochila o usa la armería.');
    }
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
    const act = button.dataset.act;
    if (act === 'cancel-place') return this.resetMode();
    const to = this.side(button);
    if (!to) return;
    const side: Side = to.side === 'loot' || to.side === 'ground' ? 'loot' : 'pack';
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
      case 'trades':
        this.close();
        return this.trades?.open();
      case 'eat':
        if (selected?.from.side === 'pack' && isFood(selected.item.id)) {
          this.resetMode();
          this.trades?.eat(selected.item.id);
        }
        return;
      case 'close':
        return side === 'pack'
          ? this.close()
          : this.ground
            ? this.leaveGround()
            : this.leaveCorpse();
      case 'fold':
        this.folded[side] = !this.folded[side];
        return this.render();
      case 'back': {
        const parent = { ...to, path: to.path?.slice(0, -1) };
        if (selected) return this.transfer(selected, parent);
        if (parent.side === 'ground') this.ground = parent;
        else this.path.pop();
        return this.resetMode();
      }
      case 'place-pack':
      case 'place':
        this.dropping = act === 'place-pack' ? 'pack' : 'pick';
        return this.render();
      case 'gather':
        if (this.ground) this.run({ type: 'gather', from: this.ground, to: this.bag });
        return;
      case 'recover': {
        const path = this.ground?.path;
        if (!this.ground || !path?.length) return;
        const parent = { ...this.ground, path: path.slice(0, -1) };
        const slot = path[path.length - 1];
        const item = container(this.loot, parent)?.[slot];
        if (item) this.transfer({ from: parent, item, slot, count: 1 }, this.bag);
        return;
      }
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
    if (to.side === 'ground') {
      if (!pick.item.inside) return this.transfer(pick, this.bag);
      this.ground = { ...to, path: [...(to.path ?? []), slot] };
      return this.resetMode();
    }
    if (to.side === 'loot' || to.side === 'gear') return this.transfer(pick, this.bag);
    const { id, inside } = pick.item;
    if (inside) {
      this.path = [...this.path, slot];
      return this.resetMode();
    }
    if (gear(id) || this.ground || (this.trades && isFood(id))) return this.choose(pick);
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

  private tradeTools() {
    if (!this.trades) return '';
    const hook = this.loot.skills[this.hero].hook;
    const tools = 'Pico y caña' + (hook ? ' con anzuelo de cobre' : '');
    return `<button type="button" class="bag-trades" data-act="trades"
      aria-label="Oficios · ${tools}" title="${tools} · Uso automático">
      Oficios ${tradeIcon('pickaxe')}${tradeIcon('rod')}${hook ? tradeIcon('hook') : ''}
      <span aria-hidden="true">›</span></button>`;
  }

  private controls() {
    const pick = this.selected;
    const piece = pick && gear(pick.item.id);
    const eat =
      this.trades && pick?.from.side === 'pack' && isFood(pick.item.id)
        ? '<button data-act="eat">Comer 1</button>'
        : '';
    const equip =
      piece && pick.from.side !== 'gear'
        ? `<button data-act="equip" ${piece.classes.includes(this.hero) ? '' : 'disabled'}>Equipar</button>`
        : '';
    const share =
      pick && pick.item.id !== 'pack'
        ? `<button data-act="share">${this.storage === 'pack' ? 'A la armería' : 'A la mochila'}</button>`
        : '';
    const locations = this.carrying
      ? ''
      : Object.values(this.loot.ground)
          .filter(({ items }) => items.some((item) => item?.id === 'pack'))
          .map(
            ({ ref }) =>
              (ref.id ? 'Cavernas' : 'Havenreach') + ' · X ' + ref.tile.x + ' Y ' + ref.tile.y,
          )
          .join(' / ');
    const hint = this.manual
      ? 'Elige un objeto para moverlo'
      : this.storage === 'stash'
        ? 'Compartida entre las cuatro clases'
        : !this.carrying
          ? 'Mochila en el suelo · ' + locations
          : 'Toca para equipar o arrastra al mapa';
    const place = pick
      ? '<button data-act="place">Soltar</button>'
      : !this.manual && this.carrying && this.storage === 'pack' && !this.path.length
        ? '<button draggable="true" data-act="place-pack" title="Arrastra al mapa o elige una casilla">Dejar mochila</button>'
        : '';
    return `<div class="bag-controls">
      ${pick ? details(pick.item, this.hero) : '<span>' + hint + '</span>'}
      ${pick && pick.item.count > 1 ? `<label><input type="range" min="1" max="${pick.item.count}" value="${pick.count}" aria-label="Cantidad a mover"><output>× ${pick.count}</output></label>` : ''}
      <div class="item-commands">${equip}${eat}${place}${share}<button type="button" data-act="manual">${pick || this.manual ? 'Cancelar' : 'Mover o dividir'}</button></div>
    </div>`;
  }
  private groundTools(ref: GroundRef, pack: Pack) {
    const hasRoom = this.storage === 'stash' || this.carrying;
    const canTake = hasRoom && pack.some((item) => item && item.id !== 'pack');
    const isPack = pack.length === goods.pack.size;
    const recover = ref.path?.length
      ? `<button class="bag-take" data-act="recover" ${isPack ? (this.carrying ? 'disabled' : '') : hasRoom ? '' : 'disabled'}>${isPack ? 'Recuperar mochila' : 'Recoger bolsa'}</button>`
      : '';
    return `<div class="bag-actions">
      <button class="${recover ? 'bag-knife' : 'bag-take'}" data-act="gather" ${canTake ? '' : 'disabled'}>${recover ? 'Recoger contenido' : 'Recoger todo'}</button>
      ${recover}
      ${isPack && this.carrying ? '<small>Ya llevas otra mochila.</small>' : ''}
    </div>`;
  }
  private panel(side: Side, pack: Pack) {
    const body = side === 'loot';
    const hidden = this.folded[side];
    const ground = body && this.ground;
    const level = ground ? (ground.path?.length ?? 0) : body ? 0 : this.path.length;
    const nested = level > 0;
    const magno = this.body?.source === 1;
    const title = ground
      ? nested
        ? pack.length === goods.pack.size
          ? 'Mochila'
          : 'Bolsa'
        : 'Suelo'
      : body
        ? magno
          ? 'Dragón magno'
          : 'Dragón'
        : nested
          ? 'Bolsa'
          : 'Inventario';
    const used = pack.filter(Boolean).length;
    const meta = ground
      ? `X ${ground.tile.x} · Y ${ground.tile.y} · ${used}/${pack.length}`
      : body
        ? 'Botín · ' + used
        : nested
          ? 'Nivel ' + (this.path.length + 1) + ' · ' + used + '/' + pack.length
          : heroes[this.hero];
    const left = nested
      ? command('back', 'Volver al contenedor anterior', 'M10 3L5 8l5 5')
      : icon(ground ? 'pouch' : body ? (magno ? 'redScales' : 'scales') : 'pack');
    const tab = (id: 'pack' | 'stash', label: string) =>
      `<button data-storage="${id}" aria-pressed="${id === this.storage}">${label}${this.storage === id && !nested && pack.length ? ' <small>' + used + '/' + pack.length + '</small>' : ''}</button>`;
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
            : this.tradeTools() +
              paperDoll(this.loot.equipped[this.hero], this.hero, this.stats, selected) +
              '<div class="bag-tabs">' +
              tab('pack', 'Mochila') +
              tab('stash', 'Armería') +
              '</div>'
        }
        <div class="bag-grid" data-grid="${ground ? [groundKey(ground), ...(ground.path ?? [])].join('-') : body ? 'loot-' + this.corpse : [this.storage, this.hero, ...this.path].join('-')}">${cells}</div>
        ${ground ? this.groundTools(ground, pack) : body ? this.tools() : this.controls()}
      </div>`
      }
    </aside>`;
  }
  private render() {
    this.dragged = undefined;
    if (!this.opened) return this.root.replaceChildren();
    if (this.dropping) {
      const id = this.dropping === 'pack' ? 'pack' : this.selected!.item.id;
      this.root.innerHTML = `<div class="place-prompt plaque" role="status">${icon(id)}<div>${goods[id].name}<small>Elige una casilla cercana</small></div><button data-act="cancel-place">Cancelar</button></div>`;
      return;
    }
    const scroll = new Map(
      Array.from(this.root.querySelectorAll<HTMLElement>('[data-grid]'), (e) => [
        e.dataset.grid,
        e.scrollTop,
      ]),
    );
    const content = this.ground
      ? this.panel('loot', container(this.loot, this.ground)!)
      : this.body
        ? this.panel('loot', this.body.items)
        : '';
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
