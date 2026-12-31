import { afterEach, describe, expect, it, vi } from 'vitest';
import { cavern, surface } from '../src/explore/havenreach';
import { InventoryStore } from '../src/explore/inventory-store';
import { Loot, move, stack } from '../src/explore/loot';
import { routeTo } from '../src/explore/motion';
import { RoomLoot } from '../src/explore/room-loot';
import { TradeSession, type Trader } from '../src/explore/trade-session';
import { charges, countItem, foodBonus, inReach, rank, sites } from '../src/explore/trades';

const site = (id: string) => sites.find((s) => s.id === id)!;
function at(id: string, actor = 11): Trader {
  const { stand, below } = site(id);
  return { id: actor, selected: 0, tile: stand, below, hero: { hp: 100 }, progress: 0 };
}
const start = (site: string) => ({ type: 'start', site });
const craft = (recipe: string) => ({ type: 'craft', recipe });
const eat = (food: string) => ({ type: 'eat', food });
const reel = { type: 'reel' };

describe('Trade sites and reservations', () => {
  it('uses ten distinct blocked markers with walkable, reachable activation tiles', () => {
    expect(new Set(sites.map((s) => s.id)).size).toBe(10);
    for (const s of sites) {
      const world = s.below ? cavern : surface;
      expect(world.terrain.canStandAt(s.tile.x, s.tile.y)).toBe(false);
      const path = routeTo(s.below ? world.landing : world.spawn, s.stand, (x, y) =>
        world.terrain.canStandAt(x, y),
      );
      expect(path?.length, s.id).toBeGreaterThan(0);
      expect(inReach(s, at(s.id))).toBe(true);
      expect(inReach(s, { ...at(s.id), below: !s.below })).toBe(false);
    }
  });

  it('serializes a contested last charge, including a third observer, and refills after restart', () => {
    const room = new RoomLoot();
    const loot = room.forTrade(0),
      guest = room.forTrade(1);
    const [a, b, c] = [31, 32, 33].map((id) => at('village', id));
    const jobs = new TradeSession();
    const mine = start('village');
    jobs.act(loot, a, mine, 0);
    expect(jobs.tick(loot, a, 2499).changed).toBe(false);
    expect(jobs.tick(loot, a, 2500).changed).toBe(true);
    room.tradeChanged();
    expect(jobs.tick(loot, a, 2501).changed).toBe(false);
    expect(charges(guest, site('village'), 2501)).toBe(1);
    jobs.act(guest, b, mine, 2501);
    expect(jobs.act(loot, a, mine, 2501).notice).toMatch(/ocupada/);
    expect(jobs.view(c.id, 2501)).toEqual({ busy: ['village'], now: 2501 });
    expect(jobs.view(b.id, 2501).job?.phase).toBe('mining');
    expect(jobs.tick(guest, b, 5001).changed).toBe(true);
    room.tradeChanged();
    expect(jobs.act(loot, a, mine, 5001).notice).toMatch(/agotada/);
    expect(jobs.view(c.id, 5002).busy).toEqual([]);
    expect(room.currentRevision).toBe(2);
    const restored = RoomLoot.restore(room.serialize());
    for (const seat of [0, 1] as const) {
      const saved = Loot.restore(restored.snapshot(seat).inventory)!;
      expect(countItem(saved.packs[0], 'copper')).toBe(1);
      expect(saved.skills[0].xp.mining).toBe(1);
      expect(saved.skills[1].xp.mining).toBe(0);
      expect(charges(saved, site('village'), 95000)).toBe(0);
      expect(charges(saved, site('village'), 95001)).toBe(2);
    }
  });

  it('interrupts without spending a charge on movement, damage, change of floor, switch, cancel or disconnect', () => {
    const jobs = new TradeSession(),
      loot = new Loot(),
      hero = at('village');
    const before = loot.serialize();
    const mine = start('village');
    for (const change of [
      { tile: surface.spawn },
      { progress: 0.1 },
      { hero: { hp: 99 } },
      { hero: { hp: 0 } },
      { selected: 1 },
      { below: true },
    ]) {
      jobs.act(loot, hero, mine, 0);
      expect(jobs.tick(loot, { ...hero, ...change }, 3000)).toMatchObject({
        refresh: true,
        changed: false,
      });
      expect(jobs.hasJob(hero.id)).toBe(false);
    }
    jobs.act(loot, hero, mine, 0);
    expect(jobs.tick(loot, hero, 3000, true).changed).toBe(false);
    jobs.act(loot, hero, mine, 0);
    expect(jobs.act(loot, hero, { type: 'cancel' }, 1).refresh).toBe(true);
    jobs.act(loot, hero, mine, 0);
    expect(jobs.cancel(hero.id)).toBe(true);
    expect(jobs.tick(loot, hero, 3000).changed).toBe(false);
    expect(loot.serialize()).toBe(before);
  });

  it('checks ranks, distance, availability and capacity again on completion', () => {
    const jobs = new TradeSession(),
      loot = new Loot(),
      hero = at('iron');
    expect([0, 4, 5, 14, 15].map(rank)).toEqual([
      'Aprendiz',
      'Aprendiz',
      'Oficial',
      'Oficial',
      'Maestro',
    ]);
    loot.skills[0].xp.mining = 4;
    expect(jobs.act(loot, hero, start('iron'), 0).notice).toContain('Oficial');
    jobs.act(loot, at('forest'), start('forest'), 0);
    expect(jobs.tick(loot, at('forest'), 2500).notice).toContain('Oficial');
    jobs.act(loot, hero, start('iron'), 3000);
    expect(jobs.tick(loot, hero, 5500).notice).toContain('Hierro');
    expect(countItem(loot.packs[0], 'iron')).toBe(1);
    jobs.act(loot, hero, start('iron'), 6000);
    loot.packs[0].fill(stack('gold'));
    expect(jobs.tick(loot, hero, 8500).notice).toContain('espacio');
    expect(loot.skills[0].xp.mining).toBe(6);
    expect(charges(loot, site('iron'), 8500)).toBe(1);
    expect(jobs.act(loot, hero, start('iron'), 9000).notice).toContain('espacio');
  });

  it('rejects forged actions, wrong floor, distant attempts and inventory spoofing', () => {
    const jobs = new TradeSession(),
      loot = new Loot();
    loot.stash[0] = stack('copper', 2);
    loot.packs[1][3] = stack('copper', 2);
    loot.packs[0][3] = stack('ham');
    const before = loot.serialize();
    for (const action of [
      null,
      {},
      start('constructor'),
      start('fire'),
      start('iron'),
      craft('toString'),
      craft('hook'),
      eat('ham'),
      eat('__proto__'),
      { ...craft('hook'), selected: 1, materials: [], xp: 20 },
    ]) {
      expect(jobs.act(loot, at('bench'), action, 0).changed).toBe(false);
    }
    expect(jobs.act(loot, { ...at('path'), below: true }, start('path'), 0).refresh).toBe(false);
    expect(jobs.act(loot, at('village'), craft('smoked'), 0).changed).toBe(false);
    expect(jobs.act(loot, { ...at('fire'), hero: { hp: 0 } }, craft('smoked'), 0).changed).toBe(
      false,
    );
    expect(jobs.hasJob(at('bench').id)).toBe(false);
    expect(loot.serialize()).toBe(before);
  });
});

describe('Fishing, cooking and leatherwork', () => {
  it('keeps the bite private, permits both anglers and grants one fish per cast', () => {
    const jobs = new TradeSession(() => 0);
    const loot = new Loot(),
      guest = loot.forPlayer(new Loot());
    const a = at('dock'),
      b = at('dock2', 12);
    jobs.act(loot, a, start('dock'), 0);
    expect(jobs.act(guest, at('dock', 12), start('dock'), 0).notice).toMatch(/otro puesto/);
    jobs.act(guest, b, start('dock2'), 0);
    expect(jobs.view(a.id, 0)).toEqual({
      now: 0,
      busy: ['dock2'],
      job: { site: 'dock', phase: 'waiting', until: 0 },
    });
    jobs.tick(loot, a, 2000);
    expect(jobs.view(a.id, 2000).job).toMatchObject({ phase: 'bite', until: 4000 });
    expect(jobs.view(b.id, 2000).job?.phase).toBe('waiting');
    expect(jobs.act(loot, a, reel, 3999).changed).toBe(true);
    expect(jobs.act(loot, a, reel, 3999).changed).toBe(false);
    expect(jobs.act(guest, b, reel, 1999).changed).toBe(false);
    expect(countItem(loot.packs[0], 'trout')).toBe(1);
    expect(loot.skills[0].xp.fishing).toBe(1);
    expect(guest.skills[0].xp.fishing).toBe(0);
    jobs.act(guest, b, start('dock2'), 5000);
    jobs.tick(guest, b, 7000);
    expect(jobs.act(guest, b, reel, 9000).changed).toBe(false);
  });

  it('crafts a permanent hook once, extending the reaction window to three seconds', () => {
    const jobs = new TradeSession(() => 0.5);
    const loot = new Loot();
    loot.packs[0][3] = stack('copper', 4);
    expect(jobs.act(loot, at('bench'), craft('hook'), 0).changed).toBe(true);
    expect(jobs.act(loot, at('bench'), craft('hook'), 1).changed).toBe(false);
    const restored = Loot.restore(loot.serialize())!;
    expect(countItem(restored.packs[0], 'copper')).toBe(2);
    expect(restored.skills[0].xp.mining).toBe(1);
    expect(restored.skills[1].hook).toBe(false);
    const a = at('river');
    jobs.act(restored, a, start('river'), 1000);
    expect(jobs.tick(restored, a, 4499).refresh).toBe(false);
    jobs.tick(restored, a, 4500);
    expect(jobs.view(a.id, 4500).job?.until).toBe(7500);
    expect(jobs.act(restored, a, reel, 7400).changed).toBe(true);
  });

  it('combines nested ingredients with one dragon harvest per bag and preserves capacity on reload', () => {
    const jobs = new TradeSession(),
      loot = new Loot();
    for (const source of [0, 1]) {
      const body = loot.drop(source, () => 0.5);
      expect(loot.harvest(body, 0, 'skin')).toBeNull();
      const pouch = loot.packs[0][2]!.inside!;
      pouch[3] = stack('pouch');
      const inner = pouch[3]!.inside!;
      for (const id of source === 0 ? ['hide', 'scales'] : ['redHide', 'redScales']) {
        const items = loot.bodies[body].items;
        move(
          items,
          items.findIndex((s) => s?.id === id),
          inner,
        );
      }
      inner[3] = stack(source === 0 ? 'copper' : 'iron');
      pouch[4] = stack(source === 0 ? 'copper' : 'iron');
      expect(
        jobs.act(loot, at('bench'), craft(source === 0 ? 'satchel' : 'greatBag'), 0).changed,
      ).toBe(true);
    }
    const saved = Loot.restore(loot.serialize())!;
    expect(saved.packs[0][3]?.inside).toHaveLength(12);
    expect(saved.packs[0][4]?.inside).toHaveLength(16);
    expect(saved.skills[0].xp.leather).toBe(2);
    expect(countItem(saved.packs[0], 'copper')).toBe(0);
    expect(countItem(saved.packs[0], 'redScales')).toBe(0);
    expect(move(saved.packs[0], 3, saved.packs[0][3]!.inside!)).toBe(0);
  });

  it('rolls back a partial output and uses newly freed space when crafting', () => {
    const jobs = new TradeSession(),
      loot = new Loot(),
      actor = at('fire');
    const pack = loot.packs[0];
    pack.fill(stack('gold'));
    pack[0] = stack('stew', 98);
    pack[1] = stack('trout', 2);
    pack[2] = stack('ham', 2);
    const before = loot.serialize();
    expect(jobs.act(loot, actor, craft('stew'), 0).changed).toBe(false);
    expect(loot.serialize()).toBe(before);
    pack[1]!.count = 1;
    expect(jobs.act(loot, actor, craft('stew'), 1).changed).toBe(true);
    expect(countItem(loot.packs[0], 'stew')).toBe(100);
    expect(loot.skills[0].xp.cooking).toBe(1);
  });

  it('cooks, shares and replaces meals, respecting the absolute five-minute expiry', () => {
    const room = new RoomLoot(),
      jobs = new TradeSession();
    const a = room.forTrade(0),
      b = room.forTrade(1),
      actor = at('fire');
    a.packs[0][3] = stack('trout', 2);
    a.packs[0][4] = stack('ham', 2);
    for (const [recipe, hp, mp] of [
      ['roast', 2, 0],
      ['smoked', 0, 1],
      ['stew', 2, 1],
    ] as const) {
      expect(jobs.act(a, actor, craft(recipe), 0).changed).toBe(true);
      expect(jobs.act(a, actor, eat(recipe), 10).changed).toBe(true);
      expect(foodBonus(a.skills[0], 11)).toEqual({ hp, mp });
      expect(foodBonus(a.skills[1], 11)).toEqual({ hp: 0, mp: 0 });
      expect(foodBonus(b.skills[0], 11)).toEqual({ hp: 0, mp: 0 });
    }
    expect(a.skills[0].xp.cooking).toBe(3);
    const saved = RoomLoot.restore(room.serialize());
    const host = saved.forTrade(0),
      guest = saved.forTrade(1);
    expect(countItem(host.packs[0], 'stew')).toBe(1);
    expect(foodBonus(host.skills[0], 300009)).toEqual({ hp: 2, mp: 1 });
    expect(foodBonus(host.skills[0], 300010)).toEqual({ hp: 0, mp: 0 });
    move(
      host.packs[0],
      host.packs[0].findIndex((s) => s?.id === 'stew'),
      guest.packs[0][2]!.inside!,
    );
    expect(jobs.act(guest, actor, eat('stew'), 1000).changed).toBe(true);
    expect(jobs.act(guest, actor, eat('stew'), 1001).changed).toBe(false);
    expect(Loot.restore(saved.snapshot(0).inventory)?.skills[0].meal?.until).toBe(300010);
    expect(Loot.restore(saved.snapshot(1).inventory)?.skills[0].meal?.until).toBe(301000);
  });
});

describe('Trade save compatibility', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('loads full pre-trades backpacks in both seats without displacing an item', () => {
    const room = new RoomLoot();
    for (const seat of [0, 1] as const)
      for (const pack of room.forTrade(seat).packs) {
        pack.fill(stack('gold', 999), 3);
        pack[2]!.inside![2] = stack('ruby', 10);
      }
    const legacy = JSON.parse(room.serialize());
    const world = JSON.parse(legacy.world);
    delete world.skills;
    delete world.veins;
    delete legacy.guest.skills;
    legacy.world = JSON.stringify(world);
    const loaded = RoomLoot.restore(JSON.stringify(legacy));
    for (const seat of [0, 1] as const) {
      const hero = loaded.forTrade(seat);
      expect(hero.skills).toHaveLength(4);
      expect(hero.packs).toEqual(room.forTrade(seat).packs);
      expect(hero.veins).toEqual({});
    }
    loaded.forTrade(1).skills[2].hook = true;
    const saved = RoomLoot.restore(loaded.serialize());
    expect(saved.forTrade(1).skills[2].hook).toBe(true);
    expect(saved.forTrade(0).skills[2].hook).toBe(false);
  });

  it('rejects invalid trade data rather than silently replacing inventory', () => {
    const invalid = [
      { veins: { fire: { charges: 1, until: 0 } } },
      { veins: { path: { charges: -1, until: 0 } } },
      { skills: [] },
      { skills: null },
    ];
    const loot = new Loot();
    for (const patch of invalid) {
      expect(
        Loot.restore(JSON.stringify({ ...JSON.parse(loot.serialize()), ...patch })),
      ).toBeUndefined();
    }
    loot.skills[2].xp.leather = -2;
    expect(Loot.restore(loot.serialize())).toBeUndefined();
    loot.skills[2].xp.leather = 2;
    loot.skills[0].meal = { id: 'stew', until: 1.1 };
    expect(Loot.restore(loot.serialize())).toBeUndefined();
  });

  it('saves the first completed action on a pre-trades local save without a false conflict', () => {
    const legacy = JSON.parse(new Loot().serialize());
    delete legacy.skills;
    delete legacy.veins;
    localStorage.setItem('project-rook.explore.loot.v2', JSON.stringify(legacy));
    const store = new InventoryStore();
    const jobs = new TradeSession();
    jobs.act(store.loot, at('village'), start('village'), 0);
    expect(jobs.tick(store.loot, at('village'), 2500).changed).toBe(true);
    expect(store.saveTrade()).toBe('ok');
    expect(new InventoryStore().loot.skills[0].xp.mining).toBe(1);
  });

  it('keeps another tab’s newer state and rolls back a local storage failure', () => {
    const first = new InventoryStore(),
      second = new InventoryStore();
    first.loot.skills[0].xp.leather = 5;
    expect(first.saveTrade()).toBe('ok');
    second.loot.skills[0].hook = true;
    expect(second.saveTrade()).toBe('conflict');
    expect(second.loot.serialize()).toBe(first.loot.serialize());
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw Error('quota');
    });
    second.loot.skills[0].hook = true;
    expect(second.saveTrade()).toBe('temporary');
    expect(second.loot.serialize()).toBe(first.loot.serialize());
  });
});
