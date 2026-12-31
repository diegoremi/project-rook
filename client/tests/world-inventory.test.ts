// @vitest-environment node
import { createRequire } from 'node:module';
import { expect, it, onTestFinished, vi } from 'vitest';
import { groundKey, type GroundRef } from '../src/explore/ground';
import { cavern } from '../src/explore/havenreach';
import { goods, Loot } from '../src/explore/loot';
import { worldInventory } from '../src/explore/world-inventory';

// Vitest 2's Vite resolver strips the node: prefix from this newer built-in.
const { DatabaseSync }: typeof import('node:sqlite') = createRequire(import.meta.url)(
  'node:sqlite',
);
const url = 'https://rook.example/api/inventory';
const drop = { type: 'drop', source: 1, tile: { x: 37, y: 16 } };

function world() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(
    'CREATE TABLE world_inventory (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, inventory TEXT NOT NULL)',
  );
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
  onTestFinished(() => {
    random.mockRestore();
    sqlite.close();
  });
  // Execute the handler's actual SQL with the small part of D1 that it uses.
  const db = {
    prepare(sql: string) {
      const statement = sqlite.prepare(sql);
      let args: (string | number)[] = [];
      return {
        bind(...values: (string | number)[]) {
          args = values;
          return this;
        },
        async first<T>() {
          return (statement.get(...args) as T | undefined) ?? null;
        },
      };
    },
  };
  const get = () => worldInventory(new Request(url), db);
  const post = (payload: unknown, site = 'same-origin') =>
    worldInventory(
      new Request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': site },
        body: JSON.stringify(payload),
      }),
      db,
    );
  return { sqlite, get, post };
}

it('allows a single writer on the first drop and on subsequent revisions', async () => {
  const { get, post } = world();
  const initial = await get();
  expect(initial.headers.get('Cache-Control')).toBe('no-store');
  expect(await initial.json()).toEqual({ revision: 0, inventory: new Loot().serialize() });
  for (const revision of [0, 1]) {
    const command = { revision, action: drop };
    const writes = await Promise.all([post(command), post(command)]);
    expect(writes.map((r) => r.status).sort()).toEqual([200, 409]);
    const snapshot = await (await get()).json();
    expect(snapshot.revision).toBe(revision + 1);
    const worldLoot = Loot.restore(snapshot.inventory)!;
    expect(worldLoot.corpses).toHaveLength(revision + 1);
    const uniques = Object.values(worldLoot.bodies).flatMap((body) =>
      body.items.filter((item) => item && goods[item.id].rarity === 'unique'),
    );
    expect(uniques).toHaveLength(4);
    expect(new Set(uniques.map((item) => item?.id)).size).toBe(4);
    for (const response of writes) expect(await response.json()).toEqual(snapshot);
    const replay = await post(command);
    expect(replay.status).toBe(409);
    expect(await replay.json()).toEqual(snapshot);
  }
});

it('prevents two tabs from collecting the same unique item into different packs', async () => {
  const { get, post } = world();
  const saved = await (await post({ revision: 0, action: drop })).json();
  const loot = Loot.restore(saved.inventory)!;
  const body = loot.corpses[0].id;
  const slot = loot.bodies[body].items.findIndex((item) => item?.id === 'sunSword');
  const take = (hero: number) =>
    post({
      revision: saved.revision,
      action: {
        type: 'move',
        from: { side: 'loot', id: body },
        slot,
        item: 'sunSword',
        count: 1,
        to: { side: 'pack', id: hero },
      },
    });
  const writes = await Promise.all([take(0), take(1)]);
  expect(writes.map((r) => r.status).sort()).toEqual([200, 409]);
  const final = Loot.restore((await (await get()).json()).inventory)!;
  expect(final.bodies[body].items[slot]).toBeNull();
  expect(final.packs.flat().filter((item) => item?.id === 'sunSword')).toHaveLength(1);
});

const caveFloor: GroundRef = { side: 'ground', id: 1, tile: drop.tile };

function worldBeforeGroundItems() {
  const server = world();
  const loot = new Loot();
  const body = loot.drop(1);
  const slot = loot.bodies[body].items.findIndex((item) => item?.id === 'sunSword');
  const legacy = JSON.parse(loot.serialize());
  delete legacy.ground;
  const revision = 8;
  server.sqlite
    .prepare('INSERT INTO world_inventory VALUES (1, ?, ?)')
    .run(revision, JSON.stringify(legacy));
  const action = {
    type: 'move',
    from: { side: 'loot', id: body },
    slot,
    item: 'sunSword',
    count: 1,
    to: caveFloor,
  };
  return { ...server, revision, action };
}

it('upgrades a v2 world without resetting its loot or losing an item on a rejected placement', async () => {
  const { get, post, sqlite, revision, action } = worldBeforeGroundItems();
  const before = await (await get()).json();
  const original = Loot.restore(before.inventory)!;
  expect(original.ground).toEqual({});
  expect(original.bodies[action.from.id].items[action.slot]?.id).toBe('sunSword');
  const stairs = { ...caveFloor, tile: cavern.stair };
  expect((await post({ revision, action: { ...action, to: stairs } })).status).toBe(422);
  sqlite.exec(`CREATE TRIGGER fail_placement BEFORE UPDATE ON world_inventory
    BEGIN SELECT RAISE(ABORT, 'save unavailable'); END`);
  expect((await post({ revision, action })).status).toBe(503);
  expect(await (await get()).json()).toEqual(before);
  sqlite.exec('DROP TRIGGER fail_placement');
  expect((await post({ revision, action })).status).toBe(200);
  const after = await (await get()).json();
  expect(after.revision).toBe(revision + 1);
  const saved = Loot.restore(after.inventory)!;
  expect(saved.bodies[action.from.id].items[action.slot]).toBeNull();
  expect(saved.ground[groundKey(caveFloor)].items.filter(Boolean)).toEqual([
    { id: 'sunSword', count: 1 },
  ]);
  expect(saved.packs).toEqual(original.packs);
  expect(saved.nextBody(1)).toBe(original.nextBody(1));
});

it('delivers a unique item on the ground once across concurrent pickups, retries and reloads', async () => {
  const { get, post, revision, action } = worldBeforeGroundItems();
  expect((await post({ revision, action })).status).toBe(200);
  const placed = await (await get()).json();
  const saved = Loot.restore(placed.inventory)!;
  const slot = saved.ground[groundKey(caveFloor)].items.findIndex((s) => s?.id === 'sunSword');
  const pickup = (hero: number, version = placed.revision) =>
    post({
      revision: version,
      action: { ...action, from: caveFloor, slot, to: { side: 'pack', id: hero } },
    });
  const writes = await Promise.all([pickup(0), pickup(1)]);
  expect(writes.map((r) => r.status).sort()).toEqual([200, 409]);
  const final = await (await get()).json();
  expect(final.revision).toBe(revision + 2);
  for (const response of writes) expect(await response.json()).toEqual(final);
  const loot = Loot.restore(final.inventory)!;
  expect(loot.ground).toEqual({});
  expect(loot.packs.flat().filter((s) => s?.id === 'sunSword')).toHaveLength(1);
  expect((await pickup(2)).status).toBe(409);
  expect((await pickup(2, final.revision)).status).toBe(422);
  expect(await (await get()).json()).toEqual(final);
});

it('rejects cross-site writes, forged snapshots and invalid actions without committing', async () => {
  const { get, post } = world();
  const command = { revision: 0, action: drop };
  expect((await post(command, 'cross-site')).status).toBe(403);
  expect((await post({ revision: 0, inventory: '{}' })).status).toBe(400);
  expect((await post({ revision: 0, action: { ...drop, source: -1 } })).status).toBe(422);
  expect((await get()).status).toBe(200);
  expect((await post(command)).status).toBe(200);
});

it('never acknowledges a failed write or consumes a revision on database rollback', async () => {
  const { sqlite, get, post } = world();
  const snapshot = await (await post({ revision: 0, action: drop })).json();
  sqlite.exec(`CREATE TRIGGER fail_save BEFORE UPDATE ON world_inventory
    BEGIN SELECT RAISE(ABORT, 'save unavailable'); END`);
  const command = { revision: 1, action: drop };
  expect((await post(command)).status).toBe(503);
  expect(await (await get()).json()).toEqual(snapshot);
  sqlite.exec('DROP TRIGGER fail_save');
  expect((await post(command)).status).toBe(200);
});

it('preserves corrupted saves instead of recreating the world and minting duplicate uniques', async () => {
  const { sqlite, get, post } = world();
  sqlite.exec("INSERT INTO world_inventory VALUES (1, 3, 'broken')");
  expect((await get()).status).toBe(503);
  expect((await post({ revision: 3, action: drop })).status).toBe(503);
  expect(sqlite.prepare('SELECT inventory FROM world_inventory').get()).toEqual({
    inventory: 'broken',
  });
});
