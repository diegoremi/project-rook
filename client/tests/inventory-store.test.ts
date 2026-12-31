import { afterEach, expect, it, vi } from 'vitest';
import { InventoryStore } from '../src/explore/inventory-store';
import { Loot } from '../src/explore/loot';

const key = 'project-rook.explore.loot.v2';
const timers = ['project-rook.respawn.0', 'project-rook.respawn.1'];

afterEach(() => {
  delete document.documentElement.dataset.world;
  vi.unstubAllGlobals();
  localStorage.clear();
});

function hosted() {
  document.documentElement.dataset.world = 'havenreach';
  const request = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', request);
  return request;
}

function snapshot(revision: number, loot: Loot, status = 200) {
  return Response.json({ revision, inventory: loot.serialize() }, { status });
}

it('clears previous loot and respawn timers once, preserving the new save and unrelated data', async () => {
  const legacy = 'project-rook.explore.loot.v1';
  for (const name of [legacy, ...timers]) localStorage.setItem(name, 'old');
  localStorage.setItem('preferences', 'keep');
  const saved = new Loot();
  saved.drop(1, () => 0.5);
  localStorage.setItem(key, saved.serialize());
  const first = await InventoryStore.open();
  expect(first.loot.serialize()).toBe(saved.serialize());
  for (const name of [legacy, ...timers]) expect(localStorage.getItem(name)).toBeNull();

  for (const name of timers) localStorage.setItem(name, 'new');
  const resumed = await InventoryStore.open();
  expect(resumed.loot.serialize()).toBe(saved.serialize());
  for (const name of timers) expect(localStorage.getItem(name)).toBe('new');
  expect(localStorage.getItem('preferences')).toBe('keep');
});

it('uses only world inventory in hosted mode, even with a valid browser save', async () => {
  const local = new Loot();
  local.drop(1, () => 0.5);
  localStorage.setItem(key, local.serialize());
  hosted()
    .mockResolvedValueOnce(snapshot(0, new Loot()))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  const world = await InventoryStore.open();
  expect(world.loot.corpses).toHaveLength(0);
  await expect(InventoryStore.open()).rejects.toThrow();
  expect(localStorage.getItem(key)).toBe(local.serialize());
});

it('keeps selected item references on unchanged or older refreshes, but applies newer snapshots', async () => {
  const loot = new Loot();
  loot.drop(0, () => 0.5);
  const request = hosted().mockResolvedValueOnce(snapshot(3, loot));
  const world = await InventoryStore.open();
  const item = world.loot.bodies[0].items[0];
  for (const revision of [3, 2]) {
    request.mockResolvedValueOnce(snapshot(revision, loot));
    expect(await world.refresh()).toBe(false);
    expect(world.loot.bodies[0].items[0]).toBe(item);
  }
  loot.drop(1, () => 0.5);
  request.mockResolvedValueOnce(snapshot(4, loot));
  expect(await world.refresh()).toBe(true);
  expect(world.loot.corpses).toHaveLength(2);
});

it('retries a lost response at the original revision and accepts the already committed drop once', async () => {
  const action = { type: 'drop', source: 1, tile: { x: 37, y: 16 } } as const;
  const loot = new Loot();
  const request = hosted().mockResolvedValueOnce(snapshot(7, loot));
  const world = await InventoryStore.open();
  loot.drop(action.source, () => 0.5, action.tile);
  request
    .mockRejectedValueOnce(new Error('lost response'))
    .mockResolvedValueOnce(snapshot(8, loot, 409));
  expect(await world.commit(action)).toBe('conflict');
  expect(request).toHaveBeenCalledTimes(3);
  for (const [, init] of request.mock.calls.slice(1)) {
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ revision: 7, action });
  }
  expect(world.loot.serialize()).toBe(loot.serialize());
});
