import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Loot } from '../src/explore/loot';
import { RoomSession, type RoomSave } from '../src/explore/room-session';
import type { Join } from '../src/explore/room-protocol';

const host = '11111111-1111-4111-8111-111111111111';
const guest = '22222222-2222-4222-8222-222222222222';
const invite = '33333333-3333-4333-8333-333333333333';
const other = '44444444-4444-4444-8444-444444444444';
const rejoin = (token: string): Join => ({ type: 'join', version: 1, token });
const create = { ...rejoin(host), create: true, invite };
const accept = { ...rejoin(guest), invite };

function setup() {
  let saved: RoomSave | undefined;
  let now = 1000;
  const persist = vi.fn((data: RoomSave) => {
    saved = structuredClone(data);
  });
  const open = () => new RoomSession(saved && structuredClone(saved), now, persist);
  const room = open();
  function step(session = room) {
    now += 50;
    return session.tick(50, now);
  }
  return { room, open, step, persist };
}

describe('Havenreach online room', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });
  afterEach(() => vi.restoreAllMocks());

  it('only admits the invited second player and keeps both claims after restarts', () => {
    const { room, open, step, persist } = setup();
    expect(room.join(accept)).toBe('expired');
    expect(room.join({ ...create, invite: host })).toBe('invalid');
    expect(room.join({ ...create, token: 'bad' })).toBe('invalid');
    expect(persist).not.toHaveBeenCalled();
    expect(room.join(create)).toMatchObject({ seat: 0, invite });
    expect(room.join({ ...create, token: other })).toBe('invalid');
    expect(room.join(rejoin(guest))).toBe('invalid');
    expect(room.join({ ...accept, invite: other })).toBe('invalid');
    expect(room.join(accept)).toMatchObject({ seat: 1 });
    expect(room.join(accept)).not.toHaveProperty('invite');
    expect(room.join(create)).not.toHaveProperty('invite');
    expect(persist).toHaveBeenCalledTimes(2);
    const resumed = open();
    expect(resumed.join({ ...accept, token: other })).toBe('full');
    expect(resumed.join(rejoin(guest))).toMatchObject({ seat: 1 });
    expect(resumed.join(rejoin(host))).toMatchObject({ seat: 0 });
    const { frames } = step(resumed);
    expect(frames.get(0)?.me.selected).toBe(0);
    expect(frames.get(1)?.me.selected).toBe(1);
    expect(JSON.stringify([...frames])).not.toContain(guest);
    expect(persist).toHaveBeenCalledTimes(2);
  });

  it('rejects invalid controls, ignores supplied gear and restores each chosen class', () => {
    const { room, open, step, persist } = setup();
    room.join(create);
    expect(room.command(1, { type: 'stairs' })).toBe(false);
    for (const command of [
      null,
      {},
      { type: 'steer', x: 2, y: 0 },
      { type: 'go', tile: { y: 2 } },
      { type: 'select', index: 4 },
      { type: 'cast', slot: -1 },
      { type: 'gear', gear: { attack: 1000 } },
      { type: 'auto', target: 9 },
      { type: 'focus', target: '0' },
    ]) {
      expect(room.command(0, command)).toBe(false);
    }
    room.command(0, { type: 'select', index: 3, gear: { speed: 800, defense: 1000 } });
    room.command(0, { type: 'steer', x: 0, y: -1 });
    expect(step().frames.get(0)?.me.progress).toBe(0.25);
    const resumed = open();
    resumed.join(rejoin(host));
    expect(step(resumed).frames.get(0)?.me.selected).toBe(3);
    expect(persist).toHaveBeenCalledTimes(2);
    resumed.leave(0);
    expect(resumed.command(0, { type: 'stairs' })).toBe(false);
    expect(resumed.inventory(0, 0, {})).toBe('invalid');
    expect(step(resumed).frames.size).toBe(0);
  });

  it('recovers exactly one drop and its respawn time without saving on every tick', () => {
    const { room, open, step, persist } = setup();
    room.join(create);
    room.join(accept);
    room.command(1, { type: 'follow' });
    room.command(0, { type: 'stairs' });
    for (let i = 0; i < 60; i++) step();
    for (const seat of [0, 1] as const) room.command(seat, { type: 'auto', target: 0 });
    let drops = 0;
    for (let i = 0; i < 300; i++) {
      const { changed, frames } = step();
      if (changed) drops++;
      expect(frames.get(0)!.drops).toEqual([]);
      expect(frames.get(1)!.drops).toEqual([]);
      if (changed) break;
    }
    expect(drops).toBe(1);
    expect(persist).toHaveBeenCalledTimes(3);
    const resumed = open();
    resumed.join(rejoin(guest));
    expect(resumed.snapshot(1)).toEqual(room.snapshot(1));
    expect(Loot.restore(resumed.snapshot(1).inventory)!.corpses).toHaveLength(1);
    resumed.command(1, { type: 'stairs' });
    for (let i = 0; i < 30; i++) step(resumed);
    const frame = step(resumed).frames.get(1)!;
    expect(frame.me.below).toBe(true);
    expect(frame.battle.targets[0].hp).toBe(0);
    expect(frame.battle.targets[0].respawnMs).toBeGreaterThan(0);
    expect(persist).toHaveBeenCalledTimes(3);
  });
});
