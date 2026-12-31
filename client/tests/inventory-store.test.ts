import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { Bags } from '../src/explore/bags';
import { surface } from '../src/explore/havenreach';
import { InventoryStore } from '../src/explore/inventory-store';
import { Loot } from '../src/explore/loot';

const key = 'project-rook.explore.loot.v2';
const timers = ['project-rook.respawn.0', 'project-rook.respawn.1'];

afterEach(() => {
  delete document.documentElement.dataset.world;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const drop = { type: 'drop', source: 0, tile: { x: 10, y: 16 } } as const;
const ground = { side: 'ground', id: 0, tile: surface.spawn } as const;

function channels() {
  const sent: unknown[] = [];
  const peers = new Set<Channel>();
  class Channel {
    onmessage?: (event: { data: unknown }) => void;
    constructor(readonly name: string) {
      peers.add(this);
    }
    postMessage(data: unknown) {
      sent.push(data);
      for (const peer of peers) {
        if (this !== peer && peer.name === this.name) peer.onmessage?.({ data });
      }
    }
    close() {
      peers.delete(this);
    }
  }
  vi.stubGlobal('BroadcastChannel', Channel);
  return { peers, sent };
}

function view(store: InventoryStore) {
  const changed = vi.fn();
  const notify = vi.fn();
  const bags = new Bags(notify, store, changed);
  onTestFinished(() => bags.dispose());
  return { bags, changed, notify };
}

it('updates a local peer after a drop and ground move, with no rebroadcast or listener leak', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  const { peers, sent } = channels();
  const first = new InventoryStore();
  const second = new InventoryStore();
  const a = view(first);
  const b = view(second);
  a.bags.drop(0);
  await Promise.resolve();
  expect(b.bags.corpses).toEqual(a.bags.corpses);
  expect(b.bags.corpses).toHaveLength(1);
  expect(first.commit({ type: 'placePack', hero: 0, to: ground })).toBe('ok');
  await Promise.resolve();
  expect(second.loot.ground).toEqual(first.loot.ground);
  expect(second.loot.packs[0]).toEqual([]);
  expect(first.commit({ type: 'placePack', hero: 0, to: ground })).toBe('invalid');
  expect(sent).toEqual(['local', 'local']);
  expect(b.changed).toHaveBeenCalledTimes(2);
  b.bags.dispose();
  expect(peers.size).toBe(1);
  a.bags.drop(1);
  await Promise.resolve();
  expect(b.bags.corpses).toHaveLength(1);
  a.bags.dispose();
  expect(peers.size).toBe(0);
});

it('resolves stale local actions against storage even if the other tab has not delivered its hint', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  const first = new InventoryStore();
  const second = new InventoryStore();
  const place = { type: 'placePack', hero: 0, to: ground } as const;
  expect(first.commit(place)).toBe('ok');
  expect(second.commit(drop)).toBe('ok');
  expect(second.loot.ground).toEqual(first.loot.ground);
  expect(first.commit(drop)).toBe('conflict');
  expect(first.loot.corpses).toHaveLength(1);
  expect(await first.refresh()).toBe(false);
});

it('falls back to storage events without BroadcastChannel and ignores stale payloads', async () => {
  vi.stubGlobal('BroadcastChannel', undefined);
  const { changed } = view(new InventoryStore());
  const saved = new Loot();
  saved.drop(0, () => 0.5);
  localStorage.setItem(key, saved.serialize());
  window.dispatchEvent(new StorageEvent('storage', { key, newValue: 'invalid' }));
  await Promise.resolve();
  window.dispatchEvent(new Event('focus'));
  await Promise.resolve();
  expect(changed).toHaveBeenCalledTimes(1);
});

it('sends only a hosted revision and reloads the other tab from the server once', async () => {
  const { sent, peers } = channels();
  const saved = new Loot();
  const request = hosted()
    .mockResolvedValueOnce(snapshot(2, saved))
    .mockResolvedValueOnce(snapshot(2, saved));
  const first = await InventoryStore.open();
  const second = await InventoryStore.open();
  view(first);
  const b = view(second);
  saved.drop(0, () => 0.5);
  request.mockResolvedValueOnce(snapshot(3, saved)).mockResolvedValueOnce(snapshot(3, saved));
  expect(await first.commit(drop)).toBe('ok');
  await vi.waitFor(() => expect(b.bags.corpses).toHaveLength(1));
  for (const peer of peers) {
    peer.onmessage?.({ data: 3 });
    peer.onmessage?.({ data: { inventory: 'not a valid snapshot' } });
  }
  expect(request).toHaveBeenCalledTimes(4);
  expect(request.mock.calls[3][1]).toEqual({ cache: 'no-store' });
  expect(sent).toEqual([3]);
  expect(second.loot.serialize()).toBe(first.loot.serialize());
});

it('coalesces focus and peer notifications during a pending post and applies the newest revision', async () => {
  const { sent, peers } = channels();
  const saved = new Loot();
  const request = hosted().mockResolvedValueOnce(snapshot(2, saved));
  const store = await InventoryStore.open();
  const { bags } = view(store);
  saved.drop(0, () => 0.5);
  request.mockResolvedValueOnce(snapshot(3, saved));
  saved.drop(1, () => 0.5);
  request.mockResolvedValueOnce(snapshot(4, saved));
  bags.drop(0);
  window.dispatchEvent(new Event('focus'));
  for (const peer of peers) peer.onmessage?.({ data: 4 });
  expect(request).toHaveBeenCalledTimes(2);
  await vi.waitFor(() => expect(bags.corpses).toHaveLength(2));
  expect(request).toHaveBeenCalledTimes(3);
  expect(sent).toEqual([3]);
});

it('retries a rejected kill after an unrelated change but never rolls a second corpse', async () => {
  const { sent } = channels();
  const saved = new Loot();
  const request = hosted().mockResolvedValueOnce(snapshot(3, saved));
  const store = await InventoryStore.open();
  view(store);
  saved.drop(1, () => 0.5);
  request.mockResolvedValueOnce(snapshot(4, saved, 409));
  saved.drop(0, () => 0.5);
  request.mockResolvedValueOnce(snapshot(5, saved));
  expect(await store.commit(drop)).toBe('ok');
  expect(JSON.parse(String(request.mock.calls[2][1]?.body)).revision).toBe(4);
  saved.drop(0, () => 0.5);
  request.mockResolvedValueOnce(snapshot(6, saved, 409));
  expect(await store.commit(drop)).toBe('conflict');
  expect(sent).toEqual([5]);
  expect(request).toHaveBeenCalledTimes(4);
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
