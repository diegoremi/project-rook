import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Bags } from '../src/explore/bags';
import { groundKey, type GroundRef } from '../src/explore/ground';
import { cavern, surface } from '../src/explore/havenreach';
import { withinReach } from '../src/explore/ground-input';
import { InventoryStore } from '../src/explore/inventory-store';
import { goods, type Item } from '../src/explore/loot';

const tile: GroundRef = { side: 'ground', id: 0, tile: surface.spawn };
const neighbor: GroundRef = { ...tile, tile: { ...surface.spawn, x: surface.spawn.x + 1 } };
const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!;
const action = (name: string) => button(`[data-act="${name}"]`);
const item = (id: Item, side: 'pack' | 'loot' = 'pack') =>
  button(`[data-side="${side}"] .bag-grid [aria-label^="${goods[id].name}"]`);

function drag() {
  const event = new Event('dragstart', { bubbles: true, cancelable: true }) as DragEvent;
  Object.defineProperty(event, 'dataTransfer', { value: { setData: vi.fn() } });
  return event;
}

describe('Ground item controls', () => {
  let store: InventoryStore;
  let bags: Bags;
  const pile = (ref: GroundRef) => store.loot.ground[groundKey(ref)]?.items.filter(Boolean);

  beforeEach(() => {
    localStorage.clear();
    store = new InventoryStore();
    bags = new Bags(vi.fn(), store);
    bags.toggle();
  });

  afterEach(() => {
    bags.dispose();
    localStorage.clear();
  });

  it('cancels placement by button or Escape without losing an item or the backpack', () => {
    const before = store.loot.serialize();
    item('skin').click();
    action('place').click();
    expect(bags.placing).toBe(true);
    expect(document.querySelector('[role="status"]')?.textContent).toContain(goods.skin.name);
    action('cancel-place').click();
    expect(bags.placing).toBe(false);
    bags.place(tile);
    action('place-pack').click();
    expect(bags.placing).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    expect(bags.placing).toBe(false);
    bags.place(tile);
    expect(bags.opened).toBe(true);
    expect(item('skin')).not.toBeNull();
    expect(store.loot.serialize()).toBe(before);
  });

  it('drags to a tile, moves the top item to another tile and picks it up with one tap', () => {
    item('skin').dispatchEvent(drag());
    expect(bags.dragging).toBe(true);
    bags.place(tile);
    expect(bags.dragging).toBe(false);
    expect(item('skin')).toBeNull();
    item('carve').dispatchEvent(drag());
    bags.place(tile);
    bags.close();
    bags.dragGround(drag(), tile);
    expect(bags.dragging).toBe(true);
    bags.place(neighbor);
    expect(pile(tile)).toEqual([{ id: 'skin', count: 1 }]);
    expect(pile(neighbor)).toEqual([{ id: 'carve', count: 1 }]);
    bags.openGround(neighbor);
    expect(bags.opened).toBe(false);
    expect(pile(neighbor)).toBeUndefined();
    bags.dragGround(drag(), tile);
    bags.dragToPack();
    expect(store.loot.ground).toEqual({});
    bags.toggle();
    expect(item('carve')).not.toBeNull();
    expect(item('skin')).not.toBeNull();
  });

  it('splits a stack, merges on the tile and gathers a mixed pile in one click', () => {
    store.loot.packs[0][5] = { id: 'gold', count: 27 };
    bags.close();
    bags.toggle();
    item('gold').click();
    const slider = document.querySelector<HTMLInputElement>('input[type="range"]')!;
    slider.value = '11';
    slider.dispatchEvent(new Event('input'));
    action('place').click();
    bags.place(tile);
    expect(pile(tile)).toEqual([{ id: 'gold', count: 11 }]);
    expect(item('gold').title).toContain('16');
    for (const id of ['gold', 'carve'] as const) {
      item(id).click();
      action('place').click();
      bags.place(tile);
    }
    bags.openGround(tile);
    expect(item('gold', 'loot').title).toContain('27');
    expect(item('carve', 'loot')).not.toBeNull();
    action('gather').click();
    expect(bags.viewingGround).toBeUndefined();
    expect(store.loot.ground).toEqual({});
    expect(item('gold').title).toContain('27');
    expect(item('carve')).not.toBeNull();
  });

  it('opens a dropped pouch in place, adds an item and recovers it with both contents', () => {
    item('skin').click();
    item('pouch').click();
    action('manual').click();
    item('pouch').click();
    action('place').click();
    bags.place(tile);
    bags.openGround(tile);
    expect(item('skin', 'loot')).not.toBeNull();
    item('carve').click();
    button('[data-side="loot"] .bag-grid [aria-label="Casilla vacía"]').click();
    expect(item('carve', 'loot')).not.toBeNull();
    action('recover').click();
    expect(store.loot.ground).toEqual({});
    item('pouch').click();
    expect(item('skin')).not.toBeNull();
    expect(item('carve')).not.toBeNull();
  });

  it('keeps a dropped backpack across reloads, lets another hero inspect it and restores it intact', () => {
    item('skin').click();
    item('pouch').click();
    const before = store.loot.serialize();
    action('place-pack').click();
    bags.place(tile);
    expect(store.loot.packs[0]).toHaveLength(0);
    bags.dispose();
    store = new InventoryStore();
    bags = new Bags(vi.fn(), store);
    bags.select(1);
    bags.openGround(tile);
    expect(action('recover').disabled).toBe(true);
    expect(item('pouch', 'loot')).not.toBeNull();
    bags.select(0);
    bags.openGround(tile);
    item('pouch', 'loot').click();
    expect(item('skin', 'loot')).not.toBeNull();
    button('[data-side="loot"] [data-act="back"]').click();
    expect(action('recover').disabled).toBe(false);
    action('recover').click();
    expect(bags.viewingGround).toBeUndefined();
    expect(store.loot.serialize()).toBe(before);
    expect(item('pouch').title).toContain('1/8');
  });
});

it('restricts dropping to visible tiles within three steps on the current floor', () => {
  const start = surface.spawn;
  expect(withinReach(surface, start, tile)).toBe(true);
  expect(withinReach(surface, start, { ...tile, tile: { x: start.x - 3, y: start.y } })).toBe(true);
  expect(withinReach(surface, start, { ...tile, tile: { x: start.x - 4, y: start.y } })).toBe(
    false,
  );
  expect(withinReach(surface, start, { ...tile, id: 1 })).toBe(false);
  expect(withinReach(surface, start, { ...tile, tile: surface.stair })).toBe(false);
  expect(withinReach(cavern, cavern.spawn, { side: 'ground', id: 1, tile: cavern.spawn })).toBe(
    true,
  );
});
