import { describe, expect, it } from 'vitest';
import { equipment, gear, slots } from '../src/explore/equipment';
import { applyAction, container, type Container } from '../src/explore/inventory-actions';
import { Loot, type Item, type Pack } from '../src/explore/loot';

const stash: Container = { side: 'stash', id: 0 };
const worn = (id: number): Container => ({ side: 'gear', id });
const pouch: Container = { side: 'pack', id: 0, path: [2] };
const drop = (world: Loot, source: number): Container => ({
  side: 'loot',
  id: world.drop(source, () => 0.5),
});
const pieces = (pack: Pack) => pack.flatMap((s) => (s && gear(s.id) ? [s.id] : []));

function transfer(world: Loot, item: Item, from: Container, to: Container, dest?: number) {
  const slot = container(world, from)!.findIndex((s) => s?.id === item);
  expect(slot).toBeGreaterThanOrEqual(0);
  return applyAction(world, { type: 'move', from, to, item, slot, dest, count: 1 });
}

describe('Dragon armories', () => {
  it('partitions the entire equipment catalogue by rarity with one piece of each kind', () => {
    const world = new Loot();
    const pools = [0, 1].map((i) => pieces(container(world, drop(world, i))!));
    for (const pool of pools) {
      expect(pool).toHaveLength(18);
      expect(new Set(pool).size).toBe(18);
    }
    expect(pools.flat().sort()).toEqual(Object.keys(equipment).sort());
    const tiers = pools.map((pool) =>
      pool.map((id) => gear(id)!.rarity).filter((tier, i, all) => tier !== all[i - 1]),
    );
    expect(tiers).toEqual([
      ['common', 'rare', 'veryRare'],
      ['epic', 'legendary', 'unique'],
    ]);
  });

  it('issues four uniques once per world even after looting, equipping, and restoring', () => {
    const world = new Loot();
    const first = drop(world, 1);
    expect(applyAction(world, { type: 'take', body: first.id, to: stash })).toBe(true);
    expect(applyAction(world, { type: 'take', body: first.id, to: stash })).toBe(false);
    const weapons = ['sunSword', 'haloScepter', 'voidStaff', 'wyrmCrossbow'] as const;
    weapons.forEach((weapon, hero) =>
      expect(transfer(world, weapon, stash, worn(hero))).toBe(true),
    );
    const restored = Loot.restore(world.serialize())!;
    expect(restored.equipped.flatMap(pieces)).toEqual(weapons);
    expect(restored.stats(2).attack).toBe(equipment.voidStaff.attack);
    const later = pieces(container(restored, drop(restored, 1))!);
    expect(later).toHaveLength(14);
    expect(later.some((id) => gear(id)!.rarity === 'unique')).toBe(false);
  });

  it('rejects duplicate uniques in nested containers and forged ownership before the first kill', () => {
    const world = new Loot();
    container(world, pouch)![0] = { id: 'sunSword', count: 1 };
    expect(Loot.restore(world.serialize())).toBeUndefined();
    expect(
      Loot.restore(JSON.stringify({ packs: world.packs, bodies: [null, null] })),
    ).toBeUndefined();
    drop(world, 1);
    expect(Loot.restore(world.serialize())).toBeUndefined();
  });
});

describe('Equipping and swapping', () => {
  it('swaps a weapon into the original bag cell and removes bonuses on unequip', () => {
    const world = new Loot();
    const body = drop(world, 0);
    expect(transfer(world, 'steelSword', body, worn(0))).toBe(true);
    expect(transfer(world, 'ironAxe', body, pouch, 4)).toBe(true);
    expect(transfer(world, 'ironAxe', pouch, worn(0))).toBe(true);
    expect(container(world, pouch)![4]?.id).toBe('steelSword');
    expect(world.stats(0).attack).toBe(equipment.ironAxe.attack);
    expect(transfer(world, 'ironAxe', worn(0), stash)).toBe(true);
    expect(world.stats(0).attack).toBe(0);
    expect(pieces(world.stash)).toEqual(['ironAxe']);
  });

  it('shares caster armor through the stash while enforcing class and slot restrictions', () => {
    const world = new Loot();
    const body = drop(world, 0);
    expect(transfer(world, 'skyRobe', body, worn(1))).toBe(true);
    expect(transfer(world, 'skyRobe', worn(1), stash)).toBe(true);
    const before = world.serialize();
    expect(transfer(world, 'skyRobe', stash, worn(0))).toBe(false);
    expect(transfer(world, 'skyRobe', stash, worn(2), slots.indexOf('head'))).toBe(false);
    expect(transfer(world, 'elmBow', body, worn(1))).toBe(false);
    expect(transfer(world, 'dawnScepter', body, worn(2))).toBe(false);
    expect(world.serialize()).toBe(before);
    const restored = Loot.restore(before)!;
    expect(transfer(restored, 'skyRobe', stash, worn(2))).toBe(true);
    expect(restored.stats(1).defense).toBe(0);
    expect(restored.stats(2).defense).toBe(equipment.skyRobe.defense);
  });

  it.each([0, 1, 2, 3])(
    'lets hero %i use either pair of boots and combines defensive bonuses',
    (hero) => {
      const world = new Loot();
      const body = drop(world, 0);
      expect(transfer(world, 'leatherBoots', body, worn(hero))).toBe(true);
      expect(world.stats(hero).speed).toBe(0);
      expect(transfer(world, 'towerShield', body, worn(hero))).toBe(true);
      expect(transfer(world, 'hasteBoots', drop(world, 1), worn(hero))).toBe(true);
      expect(world.stats(hero)).toEqual({ attack: 0, defense: 3, speed: 25 });
    },
  );

  it('rejects forged item identities, counts, paths, and attempts to bypass equip checks', () => {
    const world = new Loot();
    const body = drop(world, 0);
    const before = world.serialize();
    const action = { type: 'move', from: body, to: worn(0), item: 'gold', slot: 0, count: 1 };
    for (const invalid of [
      action,
      { ...action, item: 'steelSword' },
      { ...action, count: -1, to: stash },
      { ...action, from: { ...body, path: [0] }, to: stash },
      { type: 'take', body: body.id, to: worn(0) },
    ]) {
      expect(applyAction(world, invalid)).toBe(false);
    }
    expect(world.serialize()).toBe(before);
    world.equipped[0][slots.indexOf('weapon')] = { id: 'elmBow', count: 1 };
    expect(Loot.restore(world.serialize())).toBeUndefined();
  });
});
