import { afterEach, describe, expect, it, vi } from 'vitest';
import { terrain } from '../src/explore/havenreach';
import { Loot } from '../src/explore/loot';
import { OnlineRoom } from '../src/explore/online-room';
import { RoomNpcs, canHearVillager } from '../src/explore/room-npcs';
import type { ServerMessage } from '../src/explore/room-protocol';
import { RoomSession, type RoomSave } from '../src/explore/room-session';
import { villagers, type VillagerRequest } from '../src/explore/villagers';

const [bran, maren] = villagers;
const host = '11111111-1111-4111-8111-111111111111';
const invite = '33333333-3333-4333-8333-333333333333';
const talk = { type: 'npc', id: bran.id, action: 'talk' } as const;
const topic = { ...talk, action: 'topic1' } as const;
const bye = { ...talk, action: 'bye' } as const;
const near = (npc = bran, dx = 1, dy = 0) => ({
  tile: { x: npc.tile.x + dx, y: npc.tile.y + dy },
  below: false,
  hero: { hp: 100, maxHp: 100 },
});

describe('Private NPC dialogue', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(villagers)('offers all three rotating topics to an adjacent visitor of $id', (npc) => {
    const room = new RoomNpcs();
    const visitor = [near(npc), near(npc, -1), near(npc, 0, 1), near(npc, 0, -1)].find((v) =>
      terrain.canStandAt(v.tile.x, v.tile.y),
    )!;
    let now = 0;
    const ask = (action: VillagerRequest['action']) =>
      room.receive(visitor, { type: 'npc', id: npc.id, action }, (now += 300))?.line;
    expect(ask('topic1')).toBeUndefined();
    expect(ask('talk')).toBe('hello1');
    for (const variant of ['a', 'b', 'a'])
      for (const action of ['topic1', 'topic2', 'topic3'] as const)
        expect(ask(action)).toBe(action + variant);
    expect(ask('bye')).toBe('bye');
    expect(ask('bye')).toBeUndefined();
    expect(ask('topic2')).toBeUndefined();
    expect(ask('talk')).toBe('return');
    expect(ask('bye')).toBe('bye');
    expect(ask('talk')).toBe('hello2');
  });

  it('ignores forged data, enforces pace and isolates seats, visits and reconnections', () => {
    const a = new RoomNpcs(),
      b = new RoomNpcs();
    const me = near();
    for (const forged of [
      { id: '__proto__' },
      { action: ['talk'] },
      { action: 'gold' },
      { action: 'topic4' },
      { line: 'victory' },
      { text: 'free text' },
      { seat: 1 },
      { tile: me.tile },
    ])
      expect(a.receive(me, { ...talk, ...forged } as VillagerRequest, 0)).toBeUndefined();
    expect(a.receive(me, talk, 0)).toEqual({ type: 'npc', id: bran.id, line: 'hello1' });
    expect(a.receive(me, topic, 249)).toBeUndefined();
    expect(a.receive(me, topic, 250)?.line).toBe('topic1a');
    expect(a.receive(me, bye, 251)?.line).toBe('bye');
    expect(a.receive(me, talk, 600)?.line).toBe('return');
    expect(b.receive(me, topic, 900)).toBeUndefined();
    expect(b.receive(me, talk, 900)?.line).toBe('hello1');
    expect(b.receive(me, topic, 1200)?.line).toBe('topic1a');
    expect(a.receive(me, topic, 1200)?.line).toBe('topic1b');
    expect(new RoomNpcs().receive(me, topic, 1500)).toBeUndefined();
  });

  it('requires proximity and sight on the surface, including on each topic and goodbye', () => {
    const room = new RoomNpcs();
    const me = near();
    const cave = { ...me, below: true };
    const far = near(bran, 2);
    room.sync(me, 0);
    expect(room.receive(far, talk, 0)).toBeUndefined();
    expect(room.receive(cave, talk, 0)).toBeUndefined();
    expect(room.receive(me, talk, 0)?.line).toBe('hello1');
    expect(room.receive(near(maren), { ...topic, id: maren.id }, 300)).toBeUndefined();
    expect(room.receive(far, topic, 300)).toBeUndefined();
    expect(room.receive(cave, bye, 300)).toBeUndefined();
    room.sync(far, 300);
    room.sync(me, 600);
    expect(room.receive(me, topic, 900)).toBeUndefined();
    expect(room.receive(me, talk, 900)?.line).toBe('return');
    expect(room.sync(cave, 1200)).toBeUndefined();
    room.sync(me, 1500);
    expect(room.receive(me, topic, 1500)).toBeUndefined();
    vi.spyOn(terrain, 'canStandAt').mockImplementation(
      (x, y) => x !== me.tile.x || y !== me.tile.y,
    );
    expect(canHearVillager(bran, near(bran, 1, 1), 1)).toBe(false);
    expect(room.receive(near(bran, 1, 1), talk, 1800)).toBeUndefined();
    expect(canHearVillager(bran, near(bran, 4), 4)).toBe(false);
  });

  it('prioritizes wounds over a recent victory and expires the cue with the dragon timer', () => {
    let save!: RoomSave;
    const session = new RoomSession(undefined, 0, (data) => (save = structuredClone(data)));
    session.join({ type: 'join', version: 1, token: host, create: true, invite });
    save.respawns[1] = 1500;
    const restored = new RoomSession(save, 1000, vi.fn());
    const me = near();
    const greet = (hp: number, now: number) =>
      new RoomNpcs().receive(
        { ...me, hero: { ...me.hero, hp } },
        talk,
        now,
        restored.dragonDefeated(now),
      )?.line;
    expect(greet(50, 1000)).toBe('wounded');
    expect(greet(51, 1499)).toBe('victory');
    expect(greet(51, 1500)).toBe('hello1');
  });

  it('uses independent approach cooldowns and keeps ambient lines out of a conversation', () => {
    const a = new RoomNpcs(),
      b = new RoomNpcs();
    const outside = near(bran, 5);
    const edge = near(bran, 4);
    for (const listener of [a, b]) {
      expect(listener.sync(outside, 0)).toBeUndefined();
      expect(listener.sync(edge, 100)).toEqual({ type: 'npc', id: bran.id, line: 'ambient1' });
    }
    expect(a.sync(near(maren, -1), 1000)).toBeUndefined();
    expect(a.sync(outside, 2000)).toBeUndefined();
    expect(a.sync(edge, 45099)).toBeUndefined();
    expect(a.sync(near(bran, 3), 45100)?.line).toBe('ambient2');
    expect(a.sync(near(bran, 3), 100000)).toBeUndefined();
    expect(b.receive(near(), talk, 101)?.line).toBe('hello1');
    expect(b.sync(near(), 100000)).toBeUndefined();
    expect(b.sync(near(maren, -1), 100001)).toBeUndefined();
    expect(b.sync(outside, 109999)).toBeUndefined();
    expect(b.sync(edge, 110200)?.line).toBe('ambient2');
  });

  it('negotiates the channel independently of voice and closes it on disconnect', () => {
    const socket = {
      readyState: 1,
      send: vi.fn(),
      close: vi.fn(),
      onmessage: (_: { data: string }) => {},
    };
    vi.stubGlobal(
      'WebSocket',
      Object.assign(
        vi.fn(() => socket),
        { OPEN: 1 },
      ),
    );
    const room = new OnlineRoom(host, { type: 'join', version: 1, token: host }, vi.fn());
    const emit = (message: ServerMessage) => socket.onmessage({ data: JSON.stringify(message) });
    const welcome = {
      type: 'welcome',
      seat: 0,
      inventory: new Loot().serialize(),
      revision: 0,
      voiceAvailable: false,
    } as const;
    room.connect();
    expect(room.npcs).toBeUndefined();
    emit(welcome);
    expect(room.npcs).toBeUndefined();
    expect(socket.send).not.toHaveBeenCalled();
    emit({ ...welcome, npcs: true });
    expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ type: 'npc-ready' }));
    const channel = room.npcs!;
    channel.onEvent = vi.fn();
    channel.onDisconnect = vi.fn();
    room.comms!.onEvent = vi.fn();
    expect(channel.send(talk)).toBe(true);
    expect(socket.send).toHaveBeenCalledWith(JSON.stringify(talk));
    const reply = { type: 'npc', id: bran.id, line: 'hello1' } as const;
    emit(reply);
    expect(channel.onEvent).toHaveBeenCalledWith(reply);
    expect(room.comms!.onEvent).not.toHaveBeenCalled();
    room.close();
    expect(channel.onDisconnect).toHaveBeenCalledOnce();
    expect(channel.send(talk)).toBe(false);
  });
});
