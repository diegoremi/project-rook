import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DuoWorld } from '../src/explore/duo';
import { groundKey, validGround, type GroundRef } from '../src/explore/ground';
import { lairs, surface } from '../src/explore/havenreach';
import { Loot } from '../src/explore/loot';
import { RoomLoot } from '../src/explore/room-loot';
import type { Seat } from '../src/explore/room-protocol';
import { villagers } from '../src/explore/villagers';

const pack = { side: 'pack', id: 0 };
const ground: GroundRef = { side: 'ground', id: 0, tile: surface.spawn };
const place = { type: 'placePack', hero: 0, to: ground };
const transfer = { type: 'move', from: pack, slot: 0, item: 'skin', count: 1, to: ground };
const take = { type: 'take', body: 1, to: pack };

function players() {
  const world = new DuoWorld();
  const id = world.join()!;
  const town = world.tick(25).get(id)!.me;
  const cave = { ...town, below: true, tile: lairs[1] };
  return { town, cave };
}

function view(room: RoomLoot, seat: Seat) {
  const loot = Loot.restore(room.snapshot(seat).inventory);
  expect(loot).toBeDefined();
  return loot!;
}

describe('Room inventory', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });
  afterEach(() => vi.restoreAllMocks());

  it('shares a single corpse, one pickup and one charge per tool across both players', () => {
    const { cave } = players();
    const room = new RoomLoot();
    room.drop(1, cave.tile);
    expect(view(room, 1).corpses).toEqual(view(room, 0).corpses);
    expect(room.apply(0, cave, 1, take)).toBe('ok');
    expect(room.apply(1, cave, 1, take)).toBe('conflict');
    expect(room.apply(1, cave, 2, take)).toBe('invalid');
    const skin = { type: 'harvest', hero: 0, body: 1, tool: 'skin' };
    expect(room.apply(1, cave, 2, skin)).toBe('ok');
    expect(room.apply(0, cave, 3, skin)).toBe('invalid');
    expect(view(room, 0).bodies[1].items[0]?.id).toBe('redScales');
    const restored = RoomLoot.restore(room.serialize());
    expect(restored.snapshot(0)).toEqual(room.snapshot(0));
    expect(restored.snapshot(1)).toEqual(room.snapshot(1));
    restored.drop(1, cave.tile);
    expect(view(restored, 1).bodies[3].items.some((s) => s?.id === 'sunSword')).toBe(false);
    expect(view(restored, 1).nextBody(1)).toBe(5);
  });

  it('keeps the same class’s gear, packs and stash independent after restore', () => {
    const { cave } = players();
    const room = new RoomLoot();
    room.drop(1, cave.tile);
    const slot = view(room, 1).bodies[1].items.findIndex((s) => s?.id === 'sunSword');
    const equip = {
      type: 'move',
      from: { side: 'loot', id: 1 },
      to: { side: 'gear', id: 0 },
      slot,
      item: 'sunSword',
      count: 1,
    };
    expect(room.apply(1, cave, 1, equip)).toBe('ok');
    const stash = { ...transfer, to: { side: 'stash', id: 0 } };
    expect(room.apply(0, cave, 2, stash)).toBe('ok');
    const restored = RoomLoot.restore(room.serialize());
    expect(restored.stats(1, 0).attack).toBe(22);
    expect(restored.stats(0, 0).attack).toBe(0);
    expect(restored.snapshot(0).inventory).not.toContain('sunSword');
    expect(view(restored, 0).packs[0][0]).toBeNull();
    expect(view(restored, 0).stash[0]?.id).toBe('skin');
    expect(view(restored, 1).packs[0][0]?.id).toBe('skin');
    expect(view(restored, 1).stash[0]).toBeNull();
  });

  it('lets either player pick up nearby items, with the same revision used only once', () => {
    const { town } = players();
    const room = new RoomLoot();
    expect(room.apply(0, town, 0, transfer)).toBe('ok');
    const gather = { type: 'gather', from: ground, to: pack };
    const far = { ...town, tile: { ...town.tile, x: town.tile.x - 4 } };
    expect(room.apply(1, far, 1, gather)).toBe('invalid');
    expect(room.apply(1, town, 1, gather)).toBe('ok');
    expect(room.apply(0, town, 1, gather)).toBe('conflict');
    expect(view(room, 0).ground).toEqual({});
    expect(view(room, 1).packs[0].filter((s) => s?.id === 'skin')).toHaveLength(2);
  });

  it('validates shared backpacks on the ground, including both players after a reload', () => {
    const { town } = players();
    const room = new RoomLoot();
    expect(room.apply(1, town, 0, place)).toBe('ok');
    expect(view(room, 0).packs[0]).toHaveLength(60);
    expect(view(room, 0).serialize()).toBe(room.snapshot(0).inventory);
    expect(view(room, 1).packs[0]).toHaveLength(0);
    expect(room.apply(0, town, 1, place)).toBe('ok');
    const restored = RoomLoot.restore(room.serialize());
    expect(view(restored, 0).ground[groundKey(ground)].items.filter(Boolean)).toHaveLength(2);
    const recover = { ...transfer, item: 'pack', from: ground, to: pack };
    expect(restored.apply(1, town, 2, recover)).toBe('ok');
    expect(restored.apply(0, town, 3, { ...recover, slot: 1 })).toBe('ok');
    expect(view(restored, 0).ground).toEqual({});
    expect(view(restored, 1).packs[0][0]?.id).toBe('skin');
  });

  it.each(villagers)(
    'recovers both dropped bags from the former walkable tile under $id',
    ({ tile }) => {
      const { town } = players();
      const room = new RoomLoot();
      expect(room.apply(0, town, 0, place)).toBe('ok');
      expect(room.apply(1, town, 1, place)).toBe('ok');
      const saved = JSON.parse(room.serialize());
      const world = JSON.parse(saved.world);
      const ref = { ...ground, tile };
      const { items } = world.ground[groundKey(ground)];
      world.ground = { [groundKey(ref)]: { ref, items } };
      saved.world = JSON.stringify(world);
      const restored = RoomLoot.restore(JSON.stringify(saved));
      const piles = view(restored, 0).ground;
      expect(piles).toEqual(view(restored, 1).ground);
      expect(Object.keys(piles)).toHaveLength(1);
      const [pile] = Object.values(piles);
      expect(validGround(ref)).toBe(false);
      expect(validGround(pile.ref)).toBe(true);
      expect(pile.items).toEqual(items);
      expect(RoomLoot.restore(restored.serialize()).serialize()).toBe(restored.serialize());
      const here = { ...town, tile: pile.ref.tile };
      const recover = { ...transfer, item: 'pack', from: pile.ref, to: pack };
      expect(restored.apply(0, here, 2, recover)).toBe('ok');
      expect(restored.apply(1, here, 3, { ...recover, slot: 1 })).toBe('ok');
      expect(view(restored, 1).ground).toEqual({});
      expect(restored.apply(0, here, 4, { ...place, to: ref })).toBe('invalid');
    },
  );

  it('rejects forged kills, wrong classes, malformed locations and distant transfers without mutation', () => {
    const { town, cave } = players();
    const room = new RoomLoot();
    room.drop(1, cave.tile);
    const before = room.serialize();
    const other = { ...pack, id: 1 };
    const loot = { side: 'loot', id: 1 };
    for (const action of [
      null,
      {},
      { type: 'drop', source: 1, tile: cave.tile },
      { ...transfer, from: other },
      { ...transfer, to: other },
      { ...transfer, to: loot },
      { ...transfer, to: { side: 'ground', id: 0 } },
      { ...transfer, to: { ...ground, tile: surface.stair } },
      { ...place, hero: 1 },
      { ...place, to: { ...ground, id: 1 } },
      { ...transfer, from: { ...pack, path: 'bad' } },
      { ...transfer, to: { ...ground, tile: { x: { toString: 0 }, y: 0 } } },
      take,
      { type: 'harvest', hero: 0, body: 1, tool: 'skin' },
    ])
      expect(room.apply(0, town, 1, action)).toBe('invalid');
    expect(room.apply(1, cave, 1, { ...take, to: other })).toBe('invalid');
    expect(room.apply(0, { ...cave, tile: lairs[0] }, 1, take)).toBe('invalid');
    expect(room.apply(0, cave, 1, { type: 'harvest', hero: 1, body: 1, tool: 'skin' })).toBe(
      'invalid',
    );
    expect(room.serialize()).toBe(before);
  });

  it('rejects damaged saves, duplicate unique gear across players and missing backpacks', () => {
    const { cave } = players();
    const room = new RoomLoot();
    room.drop(1, cave.tile);
    expect(room.apply(0, cave, 1, take)).toBe('ok');
    const broken = JSON.parse(room.serialize());
    broken.guest.packs[0][3] = { id: 'sunSword', count: 1 };
    expect(() => RoomLoot.restore(JSON.stringify(broken))).toThrow();
    broken.guest.packs[0] = [];
    expect(() => RoomLoot.restore(JSON.stringify(broken))).toThrow();
    expect(() => RoomLoot.restore('{}')).toThrow();
    expect(() => RoomLoot.restore('truncated')).toThrow();
  });
});
