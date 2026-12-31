import type Phaser from 'phaser';
import { type GroundRef, type Pile, validGround } from './ground';
import type { Bags } from './bags';
import { goods, type Stack } from './loot';
import { icon } from './item-view';
import { surface } from './havenreach';
import { hasSight } from './dragons';
import type { Tile } from './motion';
import type { GroundField } from './ground-field';

const SIZE = surface.map.tilewidth;
const REACH = 3;

export function withinReach(world: typeof surface, origin: Tile, ref: GroundRef) {
  const { tile } = ref;
  return (
    ref.id === (world === surface ? 0 : 1) &&
    Math.max(Math.abs(tile.x - origin.x), Math.abs(tile.y - origin.y)) <= REACH &&
    validGround(ref) &&
    hasSight(origin, tile, (x, y) => world.terrain.canStandAt(x, y))
  );
}

// Phaser draws the piles. Transparent buttons in the same world provide HTML
// drag and drop across the canvas/inventory boundary and keyboard interaction.
export class GroundInput {
  private readonly events = new AbortController();
  private readonly layer = document.createElement('div');
  private readonly camera;
  private readonly map;
  private preview = false;
  private shownAt?: Tile;
  private x = NaN;
  private y = NaN;
  private scale = NaN;

  constructor(
    private scene: Phaser.Scene,
    private bags: Bags,
    private field: GroundField,
    private floor: number,
    private canReach: (ref: GroundRef) => boolean,
    private visit: (ref: GroundRef, inspect: boolean) => void,
    private notify: (message: string) => void,
  ) {
    this.camera = scene.cameras.main;
    this.map = scene.game.canvas.parentElement!;
    this.layer.className = 'ground-hits';
    this.map.append(this.layer);
    const { signal } = this.events;
    // Keep one continuous drop target while crossing an occupied tile.
    // Otherwise a fast release may reach its button before its first dragover.
    window.addEventListener(
      'dragstart',
      () => {
        if (bags.dragging) this.layer.classList.add('moving');
      },
      { signal },
    );
    const finish = () => {
      this.layer.classList.remove('moving');
      this.clear();
    };
    window.addEventListener('dragend', finish, { signal });
    window.addEventListener('drop', finish, { signal });
    this.map.addEventListener(
      'dragenter',
      (e) => {
        if (bags.dragging) e.preventDefault();
      },
      { signal },
    );
    this.map.addEventListener(
      'dragover',
      (e) => {
        if (!bags.dragging) return;
        e.preventDefault();
        this.mark(e);
      },
      { signal },
    );
    this.map.addEventListener(
      'drop',
      (e) => {
        if (!bags.dragging) return;
        e.preventDefault();
        this.place(this.at(e));
      },
      { signal },
    );
    this.map.addEventListener(
      'mousemove',
      (e) => {
        if (bags.placing) this.mark(e);
      },
      { signal, capture: true },
    );
    this.map.addEventListener('pointerleave', () => this.clear(), { signal });
    this.map.addEventListener(
      'dragleave',
      (e) => {
        if (!(e.relatedTarget instanceof Node) || !this.map.contains(e.relatedTarget)) this.clear();
      },
      { signal },
    );
    const backpack = document.getElementById('backpack')!;
    backpack.addEventListener(
      'dragover',
      (e) => {
        if (bags.dragging) e.preventDefault();
      },
      { signal },
    );
    backpack.addEventListener(
      'drop',
      (e) => {
        if (!bags.dragging) return;
        e.preventDefault();
        bags.dragToPack();
      },
      { signal },
    );
    scene.game.events.on('postrender', this.project, this);
  }

  private at(e: MouseEvent): GroundRef {
    const rect = this.scene.game.canvas.getBoundingClientRect();
    const camera = this.camera;
    const p = camera.getWorldPoint(
      ((e.clientX - rect.left) * camera.width) / rect.width,
      ((e.clientY - rect.top) * camera.height) / rect.height,
    );
    return {
      side: 'ground',
      id: this.floor,
      tile: { x: Math.floor(p.x / SIZE), y: Math.floor(p.y / SIZE) },
    };
  }

  private mark(e: MouseEvent) {
    const ref = this.at(e);
    this.field.highlight(ref.tile, this.canReach(ref));
    this.preview = true;
  }

  // Touch users need to see the allowed tiles before choosing a destination.
  showRange(origin: Tile) {
    if (!this.bags.placing && !this.bags.dragging) {
      if (this.shownAt) this.field.showRange([]);
      this.shownAt = undefined;
      return;
    }
    if (origin === this.shownAt) return;
    this.shownAt = origin;
    const visible: Tile[] = [];
    for (let x = origin.x - REACH; x <= origin.x + REACH; x++) {
      for (let y = origin.y - REACH; y <= origin.y + REACH; y++) {
        const tile = { x, y };
        if (this.canReach({ side: 'ground', id: this.floor, tile })) visible.push(tile);
      }
    }
    this.field.showRange(visible);
  }
  private clear() {
    if (this.preview) this.field.highlight(null, false);
    this.preview = false;
  }
  place(ref: GroundRef) {
    this.clear();
    if (!validGround(ref)) return this.notify('Elige suelo transitable fuera de la escalera.');
    if (!this.canReach(ref)) return this.notify('Elige una casilla visible a 3 pasos o menos.');
    this.bags.place(ref);
  }
  sync(piles: Record<string, Pile>) {
    this.field.sync(piles);
    const buttons = document.createDocumentFragment();
    for (const { ref, items } of Object.values(piles)) {
      if (ref.id !== this.floor) continue;
      const stacks = items.filter((s): s is Stack => !!s);
      const top = stacks.at(-1);
      if (!top) continue;
      const button = document.createElement('button');
      const { x, y } = ref.tile;
      const name = goods[top.id].name + (top.count > 1 ? ' × ' + top.count : '');
      const action =
        stacks.length > 1
          ? 'Abrir pila · ' + stacks.length + ' objetos'
          : top.inside
            ? 'Abrir'
            : 'Recoger';
      button.title = action + ' · ' + name;
      button.setAttribute('aria-label', button.title + ' · X ' + x + ' Y ' + y);
      button.type = 'button';
      button.draggable = true;
      button.innerHTML = icon(top.id);
      button.style.cssText = `left:${x * SIZE}px;top:${y * SIZE}px;width:${SIZE}px;height:${SIZE}px`;
      button.onclick = (e) => {
        if (this.bags.placing) this.place(ref);
        else this.visit(ref, e.shiftKey);
      };
      button.oncontextmenu = (e) => {
        e.preventDefault();
        if (!this.bags.placing) this.visit(ref, true);
      };
      button.ondragstart = (e) => {
        if (!this.canReach(ref)) {
          e.preventDefault();
          return this.notify('Acércate para moverlo.');
        }
        this.bags.dragGround(e, ref);
      };
      buttons.append(button);
    }
    this.layer.replaceChildren(buttons);
  }
  private project() {
    if (!this.bags.dragging && this.layer.classList.contains('moving'))
      this.layer.classList.remove('moving');
    if (this.preview && !this.bags.placing && !this.bags.dragging) this.clear();
    const { worldView, zoom } = this.camera;
    if (this.x === worldView.x && this.y === worldView.y && this.scale === zoom) return;
    this.x = worldView.x;
    this.y = worldView.y;
    this.scale = zoom;
    this.layer.style.transform = `scale(${zoom}) translate(${-this.x}px,${-this.y}px)`;
  }
  dispose() {
    this.events.abort();
    this.scene.game.events.off('postrender', this.project, this);
    this.layer.remove();
  }
}
