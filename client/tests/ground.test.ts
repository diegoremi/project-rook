import { describe, expect, it } from 'vitest';
import { GROUND_SLOTS, groundKey, validGround, type GroundRef } from '../src/explore/ground';
import { cavern, surface } from '../src/explore/havenreach';
import { applyAction, container, type Container } from '../src/explore/inventory-actions';
import { Loot, type Item } from '../src/explore/loot';

const pack: Container = { side: 'pack', id: 0 };
const stash: Container = { side: 'stash', id: 0 };
const tile: GroundRef = { side: 'ground', id: 0, tile: surface.spawn };
const neighbor: GroundRef = { ...tile, tile: { ...surface.spawn, x: surface.spawn.x + 1 } };
const below: GroundRef = { side: 'ground', id: 1, tile: cavern.spawn };
const place = { type: 'placePack', hero: 0, to: tile };

function transfer(
  world: Loot,
  from: Container,
  to: Container,
  item: Item,
  count = 1,
  dest?: number,
) {
  const slot = container(world, from)!.findIndex((s) => s?.id === item);
  expect(slot).toBeGreaterThanOrEqual(0);
  return applyAction(world, { type: 'move', from, to, slot, item, count, dest });
}

describe('Ground tiles', () => {
  it('upgrades a v2 save without rolling new loot or resetting an inventory', () => {
    const world = new Loot();
    world.drop(1, () => 0);
    expect(applyAction(world, { type: 'take', body: 1, to: stash })).toBe(true);
    const old = JSON.parse(world.serialize());
    delete old.ground;
    const restored = Loot.restore(JSON.stringify(old))!;
    expect(restored.ground).toEqual({});
    expect(restored.serialize()).toEqual(world.serialize());
  });

  it('checks terrain and stairs on each floor and never accepts forged pile addresses', () => {
    const world = new Loot();
    const before = world.serialize();
    const invalid: GroundRef[] = [
      { ...tile, id: 2 },
      { ...tile, tile: { x: -1, y: 1 } },
      { ...tile, tile: { x: 35, y: 19 } },
      { ...tile, tile: { x: 12.5, y: 4 } },
      { ...tile, tile: surface.stair },
      { ...below, tile: cavern.stair },
    ];
    for (const ref of invalid) expect(validGround(ref)).toBe(false);
    for (const to of [...invalid, { ...tile, path: [0] }]) {
      expect(transfer(world, pack, to, 'skin')).toBe(false);
      expect(applyAction(world, { ...place, to })).toBe(false);
    }
    expect(transfer(world, pack, tile, 'skin', 1, GROUND_SLOTS)).toBe(false);
    expect(world.ground).toEqual({});
    expect(world.serialize()).toBe(before);
    expect(transfer(world, pack, tile, 'skin')).toBe(true);
    const saved = JSON.parse(world.serialize());
    saved.ground[groundKey(tile)].ref = below;
    expect(Loot.restore(JSON.stringify(saved))).toBeUndefined();
  });

  it('splits, merges, moves and gathers a pile while preserving overflow', () => {
    const world = new Loot();
    world.packs[0][4] = { id: 'gold', count: 100 };
    world.packs[0][5] = { id: 'gold', count: 970 };
    expect(transfer(world, pack, tile, 'gold', 60)).toBe(true);
    expect(transfer(world, pack, tile, 'gold', 40)).toBe(true);
    expect(transfer(world, pack, tile, 'gold', 970)).toBe(true);
    expect(
      container(world, tile)!
        .slice(0, 2)
        .map((s) => s?.count),
    ).toEqual([999, 71]);
    expect(transfer(world, tile, neighbor, 'gold', 999)).toBe(true);
    expect(transfer(world, neighbor, tile, 'gold', 999)).toBe(true);
    expect(container(world, neighbor)).toBeUndefined();
    world.stash.fill({ id: 'leatherBoots', count: 1 });
    world.stash[0] = { id: 'gold', count: 998 };
    const gather = { type: 'gather', from: tile, to: stash };
    expect(applyAction(world, gather)).toBe(true);
    expect(applyAction(world, gather)).toBe(false);
    expect(world.stash[0].count).toBe(999);
    expect(applyAction(world, { ...gather, to: pack })).toBe(true);
    expect(world.packs[0].reduce((n, s) => n + (s?.id === 'gold' ? s.count : 0), 0)).toBe(1069);
    expect(world.ground).toEqual({});
  });

  it('does not remove a source item when the tile has no room', () => {
    const world = new Loot();
    for (let i = 0; i < GROUND_SLOTS; i++) {
      world.packs[0][3] = { id: 'steelSword', count: 1 };
      expect(transfer(world, pack, tile, 'steelSword')).toBe(true);
    }
    const before = world.serialize();
    expect(transfer(world, pack, tile, 'carve')).toBe(false);
    expect(applyAction(world, place)).toBe(false);
    expect(world.serialize()).toBe(before);
  });

  it('isolates both floors and swaps equipped items without losing a unique weapon', () => {
    const world = new Loot();
    const body: Container = { side: 'loot', id: world.drop(1, () => 0) };
    const worn: Container = { side: 'gear', id: 0 };
    expect(transfer(world, body, tile, 'sunSword')).toBe(false);
    expect(transfer(world, body, below, 'sunSword')).toBe(true);
    expect(transfer(world, below, tile, 'sunSword')).toBe(false);
    expect(transfer(world, below, { ...worn, id: 3 }, 'sunSword')).toBe(false);
    expect(transfer(world, below, worn, 'sunSword')).toBe(true);
    expect(world.ground).toEqual({});
    expect(transfer(world, body, below, 'emberAxe')).toBe(true);
    expect(transfer(world, below, worn, 'emberAxe')).toBe(true);
    expect(container(world, below)![0]?.id).toBe('sunSword');
    expect(transfer(world, worn, tile, 'emberAxe')).toBe(true);
    const restored = Loot.restore(world.serialize())!;
    expect(Object.keys(restored.ground)).toHaveLength(2);
    expect(transfer(restored, below, pack, 'sunSword')).toBe(true);
    expect(restored.ground[groundKey(below)]).toBeUndefined();
  });
});

describe('Bags on the map', () => {
  it('moves a filled pouch as a single item and blocks direct and indirect cycles', () => {
    const world = new Loot();
    expect(transfer(world, pack, { ...pack, path: [2] }, 'skin')).toBe(true);
    expect(transfer(world, pack, tile, 'pouch')).toBe(true);
    const inside = { ...tile, path: [0] };
    expect(transfer(world, { ...pack, id: 2 }, inside, 'pouch')).toBe(true);
    expect(transfer(world, tile, inside, 'pouch')).toBe(false);
    expect(transfer(world, tile, { ...tile, path: [0, 1] }, 'pouch')).toBe(false);
    expect(transfer(world, tile, neighbor, 'pouch')).toBe(true);
    const restored = Loot.restore(world.serialize())!;
    expect(
      applyAction(restored, { type: 'gather', from: { ...neighbor, path: [0] }, to: pack }),
    ).toBe(true);
    expect(container(restored, { ...neighbor, path: [0] })!.some(Boolean)).toBe(false);
    expect(transfer(restored, neighbor, pack, 'pouch')).toBe(true);
    expect(restored.ground).toEqual({});
  });

  it('sets down, opens, moves and wears a full backpack with a nested unique', () => {
    const world = new Loot();
    const body: Container = { side: 'loot', id: world.drop(1, () => 0) };
    expect(transfer(world, body, { ...pack, path: [2] }, 'sunSword')).toBe(true);
    for (let i = 3; i < world.packs[0].length; i++) world.packs[0][i] = { id: 'gold', count: i };
    const before = world.serialize();
    expect(applyAction(world, place)).toBe(true);
    expect(applyAction(world, place)).toBe(false);
    expect(world.packs[0]).toHaveLength(0);
    expect(transfer(world, body, pack, 'gold')).toBe(false);
    expect(transfer(world, tile, neighbor, 'pack')).toBe(true);
    const restored = Loot.restore(world.serialize())!;
    const inside = { ...neighbor, path: [0, 2] };
    expect(container(restored, inside)![0]?.id).toBe('sunSword');
    expect(transfer(restored, inside, stash, 'sunSword')).toBe(true);
    expect(transfer(restored, stash, inside, 'sunSword')).toBe(true);
    expect(transfer(restored, neighbor, pack, 'pack')).toBe(true);
    expect(restored.serialize()).toEqual(before);
    expect(restored.packs[0][2]?.inside![0]?.id).toBe('sunSword');
    expect(restored.ground).toEqual({});
    world.stash[0] = { id: 'sunSword', count: 1 };
    expect(Loot.restore(world.serialize())).toBeUndefined();
  });

  it('never nests, loses or creates a backpack through bulk pickup or forged requests', () => {
    const world = new Loot();
    const other = { ...pack, id: 1 };
    expect(applyAction(world, place)).toBe(true);
    expect(transfer(world, other, tile, 'pouch')).toBe(true);
    expect(transfer(world, tile, other, 'pack')).toBe(false);
    expect(transfer(world, tile, stash, 'pack')).toBe(false);
    expect(transfer(world, tile, tile, 'pack', 1, 1)).toBe(false);
    expect(transfer(world, tile, { ...tile, path: [1] }, 'pack')).toBe(false);
    expect(applyAction(world, { ...place, hero: 1, to: { ...tile, path: [1] } })).toBe(false);
    expect(applyAction(world, { type: 'gather', from: tile, to: stash })).toBe(true);
    expect(world.stash[0]?.id).toBe('pouch');
    expect(container(world, tile)![0]?.id).toBe('pack');
    expect(applyAction(world, { type: 'gather', from: tile, to: stash })).toBe(false);
    const saved = JSON.parse(world.serialize());
    saved.packs[0] = saved.packs[1];
    expect(Loot.restore(JSON.stringify(saved))).toBeUndefined();
    saved.packs[0] = [];
    saved.stash[1] = saved.ground[groundKey(tile)].items[0];
    delete saved.ground[groundKey(tile)];
    expect(Loot.restore(JSON.stringify(saved))).toBeUndefined();
  });
});
