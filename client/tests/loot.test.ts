import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Loot, move, takeAll, type Item, type Pack } from '../src/explore/loot';
import { Bags } from '../src/explore/bags';
import { lairs } from '../src/explore/havenreach';

const total = (pack: Pack, id: Item) =>
  pack.reduce((n, item) => n + (item?.id === id ? item.count : 0), 0);

describe('Inventory transfers', () => {
  it('partially stacks a pickup without destroying the overflow or duplicating on retry', () => {
    const source: Pack = [{ id: 'gold', count: 48 }];
    const bag: Pack = [
      { id: 'gold', count: 998 },
      { id: 'gold', count: 996 },
    ];
    expect(takeAll(source, bag)).toBe(4);
    expect(takeAll(source, bag)).toBe(0);
    expect(total(source, 'gold')).toBe(44);
    expect(total(bag, 'gold')).toBe(1998);
    expect(move(bag, 0, source)).toBe(955);
    expect(total(source, 'gold') + total(bag, 'gold')).toBe(2042);
  });

  it('splits and merges in place, and swaps unlike full stacks', () => {
    const bag: Pack = [{ id: 'gold', count: 100 }, null, { id: 'ham', count: 2 }];
    expect(move(bag, 0, bag, 1, 37)).toBe(37);
    expect(bag[0]?.count).toBe(63);
    expect(bag[1]?.count).toBe(37);
    expect(move(bag, 0, bag, 1)).toBe(63);
    expect(move(bag, 1, bag, 2, 50)).toBe(0);
    expect(move(bag, 1, bag, 2)).toBe(100);
    expect(bag).toEqual([null, { id: 'ham', count: 2 }, { id: 'gold', count: 100 }]);
  });

  it('preserves the bag on invalid quantities, invalid indices and self-drops', () => {
    const bag: Pack = [{ id: 'gold', count: 10 }, null];
    for (const n of [-1, 0, 0.5, 11, Infinity, NaN]) {
      expect(move(bag, 0, bag, 1, n)).toBe(0);
      expect(move(bag, 0, bag, n)).toBe(0);
      if (n !== 0) expect(move(bag, n, bag, 1)).toBe(0);
    }
    expect(move(bag, 0, bag)).toBe(0);
    expect(bag).toEqual([{ id: 'gold', count: 10 }, null]);
  });

  it('moves nested bags intact and rejects direct and indirect containment cycles', () => {
    const loot = new Loot();
    const [root] = loot.packs;
    const pouch = root[2]!.inside!;
    loot.drop(1, () => 0);
    const chest = loot.bodies[1]!.items;
    const rare = chest.findIndex((s) => s?.id === 'pouch');
    expect(move(chest, rare, root, 2)).toBe(1);
    const inner = pouch[0]!.inside!;
    expect(inner[1]?.id).toBe('sword');
    expect(move(root, 2, pouch)).toBe(0);
    expect(move(root, 2, inner)).toBe(0);
    expect(move(root, 0, inner)).toBe(1);
    expect(loot.harvest(1, 0, 'skin')).toBeNull();
    expect(move(pouch, 0, root)).toBe(1);
    expect(root[0]?.inside).toBe(inner);
    expect(move(pouch, 0, root)).toBe(0);
    expect(new Loot(loot.serialize()).serialize()).toEqual(loot.serialize());
  });
});

describe('Dragon loot', () => {
  it('guarantees a second container on the first Magno kill even without a rare roll', () => {
    const loot = new Loot();
    loot.drop(1, () => 0.99);
    const pouch = loot.bodies[1]!.items.find((item) => item?.id === 'pouch');
    expect(pouch?.inside?.[0]?.id).toBe('sapphire');
    expect(pouch?.inside?.[1]).toBeNull();
  });

  it('isolates the four inventories and uses the equipped character’s own tools', () => {
    const loot = new Loot();
    expect(loot.packs).toHaveLength(4);
    expect(new Set(loot.packs.map((p) => p[2]!.inside)).size).toBe(4);
    loot.drop(0, () => 0.6);
    const body = loot.bodies[0]!;
    move(loot.packs[0], 0, body.items);
    expect(loot.harvest(0, 0, 'skin')).toContain('cuchillo');
    expect(body.skin).toBe(1);
    expect(loot.harvest(0, 1, 'skin')).toBeNull();
    expect(loot.harvest(0, 2, 'skin')).toBeTruthy();
    expect(body.skin).toBe(0);
    expect(body.carve).toBe(1);
  });

  it.each([0, 1])(
    'preserves separate harvest rights and loot across revisits for dragon %i',
    (i) => {
      const loot = new Loot();
      loot.drop(i, () => 0.6);
      takeAll(loot.bodies[i]!.items, loot.packs[0]);
      expect(loot.hasCorpse(i)).toBe(true);
      expect(loot.harvest(i, 0, 'carve')).toBeNull();
      expect(loot.harvest(i, 1, 'carve')).toBeTruthy();
      const resumed = new Loot(loot.serialize());
      const body = resumed.bodies[i]!;
      expect(resumed.harvest(i, 0, 'carve')).toBeTruthy();
      expect(resumed.harvest(i, 1, 'skin')).toBeNull();
      expect(total(body.items, 'ham')).toBe(i ? 4 : 2);
      expect(total(body.items, i ? 'redScales' : 'scales')).toBeGreaterThan(0);
      expect(total(body.items, i ? 'redHide' : 'hide')).toBeGreaterThan(0);
      expect(resumed.hasCorpse(i)).toBe(true);
      takeAll(body.items, resumed.packs[1]);
      expect(resumed.hasCorpse(i)).toBe(false);
      expect(resumed.harvest(i, 0, 'skin')).toBeTruthy();
    },
  );

  it('gives every kill its own location, loot and harvest charges across reloads', () => {
    const loot = new Loot();
    const tile = { x: 34, y: 16 };
    const first = loot.drop(1, () => 0, tile);
    expect(loot.harvest(first, 0, 'skin')).toBeNull();
    tile.y++;
    const second = loot.drop(1, () => 0.99, tile);
    expect(second).not.toBe(first);
    const resumed = new Loot(loot.serialize());
    expect(resumed.corpses).toEqual([
      { id: first, source: 1, tile: { x: 34, y: 16 } },
      { id: second, source: 1, tile: { x: 34, y: 17 } },
    ]);
    expect(resumed.harvest(first, 0, 'skin')).toBeTruthy();
    expect(resumed.harvest(second, 0, 'skin')).toBeNull();
    expect(resumed.harvest(second, 0, 'carve')).toBeNull();
    expect(total(resumed.bodies[first].items, 'gold')).toBe(120);
    expect(total(resumed.bodies[first].items, 'ham')).toBe(0);
    expect(total(resumed.bodies[second].items, 'gold')).toBe(200);
    expect(total(resumed.bodies[second].items, 'ham')).toBe(4);
    expect(total(resumed.bodies[second].items, 'redScales')).toBe(5);
    expect(total(resumed.bodies[second].items, 'pouch')).toBe(0);
    takeAll(resumed.bodies[second].items, resumed.packs[0]);
    expect(resumed.hasCorpse(first)).toBe(true);
    expect(resumed.looted(second)).toBe(true);
    expect(resumed.corpses.map((c) => c.id)).toEqual([first]);
  });

  it('keeps stacked corpses on the same tile independent even after many respawns', () => {
    const loot = new Loot();
    const ids = Array.from({ length: 15 }, () => loot.drop(1, () => 0));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(loot.harvest(id, 0, 'skin')).toBeNull();
      expect(loot.harvest(id, 0, 'skin')).toBeTruthy();
    }
    const sum = (item: Item) => ids.reduce((n, id) => n + total(loot.bodies[id].items, item), 0);
    expect(sum('gold')).toBe(1800);
    expect(sum('pouch')).toBe(15);
    expect(sum('redScales')).toBe(75);
    expect(new Loot(loot.serialize()).serialize()).toEqual(loot.serialize());
  });

  it('loads old lair containers without changing remaining tools, gold or first-kill history', () => {
    const packs = new Loot().packs;
    packs[2][2]!.inside![1] = { id: 'ruby', count: 3 };
    const items: Pack = Array(8).fill(null);
    items[1] = { id: 'gold', count: 593 };
    const bodies = [
      { items: Array(8).fill(null), skin: 0, carve: 0 },
      { items, skin: 2, carve: 1 },
    ];
    const loaded = new Loot(JSON.stringify({ packs, bodies }));
    expect(loaded.packs).toEqual(packs);
    expect(loaded.corpses).toEqual([{ id: 1, source: 1, tile: lairs[1] }]);
    const loot = new Loot(loaded.serialize());
    expect(loot.looted(0)).toBe(true);
    expect(loot.bodies[1].items).toEqual(items);
    expect(loot.harvest(1, 0, 'skin')).toBeNull();
    expect(loot.harvest(1, 1, 'skin')).toBeNull();
    expect(loot.harvest(1, 0, 'skin')).toBeTruthy();
    expect(total(loot.bodies[1].items, 'redHide')).toBe(4);
    expect(loot.bodies[1].carve).toBe(1);
    const next = loot.drop(1, () => 0.99);
    expect(total(loot.bodies[next].items, 'pouch')).toBe(0);
    expect(total(loot.bodies[1].items, 'gold')).toBe(593);
  });

  it('removes spent containers from saves while retaining unique IDs and first Magno reward history', () => {
    const loot = new Loot();
    const id = loot.drop(1, () => 0.99);
    loot.harvest(id, 2, 'carve');
    loot.harvest(id, 2, 'skin');
    takeAll(loot.bodies[id].items, loot.packs[2]);
    const restored = new Loot(loot.serialize());
    expect(Object.keys(restored.bodies)).toHaveLength(0);
    expect(restored.looted(id)).toBe(true);
    expect(total(restored.packs[2], 'pouch')).toBe(2);
    const next = restored.drop(1, () => 0.99);
    expect(next).toBeGreaterThan(id);
    expect(total(restored.bodies[next].items, 'pouch')).toBe(0);
    expect(restored.harvest(id, 2, 'carve')).toBeTruthy();
  });

  it('rejects malformed or overfilled nested saves', () => {
    const original = new Loot();
    const broken = new Loot();
    broken.packs[0][2]!.inside![0] = { id: 'gold', count: 1000 };
    for (const value of ['{', 'null', '{"packs":[]}', broken.serialize()]) {
      expect(new Loot(value).serialize()).toEqual(original.serialize());
    }
  });
});

describe('Bags panel', () => {
  let bags: Bags;
  const button = (query: string) => document.querySelector<HTMLButtonElement>(query)!;
  const pack = (i: number) => button(`[data-side="pack"] [data-slot="${i}"]`);
  const body = (i: number) => button(`[data-side="loot"] [data-slot="${i}"]`);
  const click = (act: string) => button(`[data-act="${act}"]`).click();

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    bags = new Bags(() => {});
    bags.drop(0);
    bags.openCorpse(0);
  });

  afterEach(() => {
    bags.dispose();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('taps both ways, moves a split stack to a pouch and restores it after a reload', () => {
    body(0).click();
    expect(pack(3).title).toContain('Monedas de oro');
    pack(3).click();
    expect(body(0).title).toContain('Monedas de oro');
    click('manual');
    body(0).click();
    const slider = document.querySelector('input')!;
    slider.value = '17';
    slider.dispatchEvent(new Event('input'));
    pack(2).click();
    expect(body(0).title).toContain('40');
    pack(2).click();
    expect(pack(0).title).toContain('17');
    click('back');
    bags.leaveCorpse();
    expect(bags.searching).toBeNull();
    bags.select(2);
    expect(pack(2).title).toContain('0/8');
    bags.dispose();
    bags = new Bags(() => {});
    bags.openCorpse(0);
    expect(body(0).title).toContain('40');
    pack(2).click();
    expect(pack(0).title).toContain('17');
  });

  it('harvests with either a button or a knife, then collects and closes', () => {
    click('carve');
    pack(0).click();
    expect(button('[data-act="skin"]').disabled).toBe(true);
    expect(button('[data-act="carve"]').disabled).toBe(true);
    expect(bags.looted(0)).toBe(false);
    click('take');
    expect(bags.looted(0)).toBe(true);
    click('fold');
    expect(body(0)).toBeNull();
    click('fold');
    expect(body(0).title).toBe('Casilla vacía');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
    expect(bags.opened).toBe(false);
    bags.toggle();
    expect(pack(3).title).toContain('Monedas de oro');
  });

  it('keeps the open corpse distinct from the next kill and restores both positions', () => {
    const first = bags.searching!;
    click('skin');
    const second = bags.drop(0, { x: 13, y: 15 });
    expect(bags.searching).toBe(first);
    expect(button('[data-act="skin"]').disabled).toBe(true);
    bags.dispose();
    bags = new Bags(() => {});
    expect(bags.corpses).toEqual([
      { id: first, source: 0, tile: lairs[0] },
      { id: second, source: 0, tile: { x: 13, y: 15 } },
    ]);
    bags.openCorpse(second);
    expect(button('[data-side="loot"]').getAttribute('aria-label')).toBe('Dragón');
    expect(button('[data-act="skin"]').disabled).toBe(false);
    click('skin');
    click('carve');
    click('take');
    expect(pack(5).title).toContain('Escamas de dragón · 3');
    expect(pack(7).title).toContain('Jamón de dragón · 2');
    expect(bags.corpses.map((c) => c.id)).toEqual([first]);
    bags.openCorpse(first);
    expect(body(0).title).toContain('57');
    expect(button('[data-act="skin"]').disabled).toBe(true);
    expect(button('[data-act="carve"]').disabled).toBe(false);
  });

  it('accepts an internal drag only once and ignores drops from other windows', () => {
    const drag = new Event('dragstart', { bubbles: true });
    Object.defineProperty(drag, 'dataTransfer', { value: { setData: vi.fn() } });
    body(0).dispatchEvent(drag);
    pack(7).dispatchEvent(new Event('drop', { bubbles: true }));
    expect(pack(7).title).toContain('57');
    expect(body(0).title).toBe('Casilla vacía');
    pack(8).dispatchEvent(new Event('drop', { bubbles: true }));
    expect(pack(8).title).toBe('Casilla vacía');
  });
});
