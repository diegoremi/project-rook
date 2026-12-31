// @vitest-environment node
import { createRequire } from 'node:module';
import { expect, it, onTestFinished, vi } from 'vitest';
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
