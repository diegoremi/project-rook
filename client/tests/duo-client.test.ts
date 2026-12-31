import { afterEach, describe, expect, it, vi } from 'vitest';
import { DuoWorld, type Frame } from '../src/explore/duo';
import { LocalDuo } from '../src/explore/local-duo';
import { remainingRespawn, saveRespawn } from '../src/explore/local-respawns';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

async function localPair() {
  const world = new DuoWorld();
  const id = world.join()!;
  world.join();
  const frame = () => world.tick(40).get(id)!;
  const port = {
    onmessage: (_event: { data: Frame | 'ping' | 'full' }) => {},
    postMessage: vi.fn(),
    close: vi.fn(),
  };
  vi.stubGlobal(
    'SharedWorker',
    class {
      port = port;
    },
  );
  const client = new LocalDuo();
  const opened = client.open();
  const receive = (data: Frame | 'ping' | 'full') => port.onmessage({ data });
  receive(frame());
  await opened;
  client.take();
  return { client, frame, port, receive };
}

describe('Local duo and buffered frames', () => {
  it('joins with local timers, answers the worker and releases the seat', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(10_000);
    saveRespawn(0, 5000);
    const { client, port, receive } = await localPair();
    expect(client.state).toBe('connected');
    expect(port.postMessage).toHaveBeenCalledWith({ type: 'join', respawns: [5000, 0] });
    receive('ping');
    expect(port.postMessage).toHaveBeenLastCalledWith({ type: 'pong' });
    client.close();
    expect(port.postMessage).toHaveBeenLastCalledWith({ type: 'leave' });
    expect(port.close).toHaveBeenCalledOnce();
  });

  it('keeps at most 32 recent events and never mixes floors or different peers', async () => {
    const { client, frame, receive } = await localPair();
    const first = frame();
    first.notice = 'notice';
    first.events = Array.from({ length: 32 }, (_, amount) => ({ type: 'heal', amount }));
    first.other.push({ type: 'heal', amount: 7 });
    first.dragons.push({ type: 'respawn', source: 0 });
    receive(first);
    const next = frame();
    next.events.push({ type: 'heal', amount: 32 });
    next.peer = undefined;
    receive(next);
    const combined = client.take()!;
    expect(combined.events.map((e) => e.type === 'heal' && e.amount)).toEqual(
      Array.from({ length: 32 }, (_, i) => i + 1),
    );
    expect(combined.other).toEqual([]);
    expect(combined.dragons).toEqual(first.dragons);
    expect(combined.notice).toBe('notice');
    expect(client.take()).toBeUndefined();

    receive(first);
    const below = frame();
    below.me.below = true;
    receive(below);
    expect(client.take()).toMatchObject({ events: [], other: [], dragons: [], notice: null });
    client.close();
  });

  it('delivers loot received before the inventory is ready exactly once', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const { client, frame, receive } = await localPair();
    const defeated = frame();
    defeated.drops.push({ source: 1, tile: { x: 4, y: 2 }, remaining: 2000 });
    receive(defeated);
    receive(frame());
    const onDrop = vi.fn();
    client.onDrop = onDrop;
    client.take();
    client.take();
    expect(onDrop).toHaveBeenCalledOnce();
    expect(onDrop).toHaveBeenCalledWith(1, { x: 4, y: 2 });
    expect(remainingRespawn(1)).toBe(2000);
    client.close();
  });

  it('can still start solo when shared workers or browser storage are unavailable', async () => {
    vi.stubGlobal('SharedWorker', undefined);
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw Error('denied');
    });
    const client = await new LocalDuo().open();
    expect(client.state).toBe('unsupported');
    expect(client.active).toBe(false);
    expect(remainingRespawn(0)).toBe(0);
  });
});
