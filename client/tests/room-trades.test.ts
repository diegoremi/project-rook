import { describe, expect, it } from 'vitest';
import { Loot, stack } from '../src/explore/loot';
import { RoomSession, type RoomSave } from '../src/explore/room-session';
import { RoomLoot } from '../src/explore/room-loot';
import type { Seat } from '../src/explore/room-protocol';
import { countItem, sites } from '../src/explore/trades';
import { Training } from '../src/explore/training';

const host = '11111111-1111-4111-8111-111111111111';
const guest = '22222222-2222-4222-8222-222222222222';
const invite = '33333333-3333-4333-8333-333333333333';
const mining = { type: 'start', site: 'village' };

function setup(initial?: RoomLoot) {
  let now = 500;
  let saved: RoomSave | undefined = initial && {
    version: 1,
    host,
    guest,
    selected: [0, 1],
    respawns: [0, 0],
    loot: initial.serialize(),
  };
  const open = () => {
    const session = new RoomSession(structuredClone(saved), now, (data) => {
      saved = structuredClone(data);
    });
    session.join({ type: 'join', version: 1, token: host, create: true, invite });
    session.join({ type: 'join', version: 1, token: guest, invite });
    return session;
  };
  let room = open();
  const read = (seat: Seat = 0) => Loot.restore(room.snapshot(seat).inventory)!;
  const step = (ms: number) => {
    while (ms > 0) {
      const dt = Math.min(ms, 50);
      now += dt;
      room.tick(dt, now);
      ms -= dt;
    }
  };
  const go = (site: string) => {
    const tile = sites.find((s) => s.id === site)!.stand;
    for (const seat of [0, 1] as const) room.command(seat, { type: 'go', tile });
    step(6500);
    expect(room.player(0)?.tile).toEqual(tile);
    expect(room.player(1)?.tile).toEqual(tile);
  };
  return {
    step,
    go,
    read,
    restart: () => {
      room.leave(0);
      room.leave(1);
      room = open();
    },
    act: (seat: Seat, action: unknown, revision = room.snapshot(seat).revision) =>
      room.trade(seat, revision, action, now),
    view: (seat: Seat) => room.tradeView(seat, now),
    get room() {
      return room;
    },
  };
}

describe('Online trades', () => {
  it('uses confirmed positions, keeps work private, releases a disconnected miner and persists once per charge', () => {
    const q = setup();
    expect(q.act(0, { ...mining, tile: { x: 19, y: 11 }, id: 2, selected: 1 }).refresh).toBe(false);
    q.go('village');
    q.act(0, mining);
    expect(q.view(1)).toMatchObject({ busy: ['village'] });
    expect(q.view(1)?.job).toBeUndefined();
    q.step(2450);
    expect(q.room.snapshot(0).revision).toBe(0);
    q.step(50);
    expect(q.room.snapshot(0).revision).toBe(1);
    expect(q.act(0, mining, 0).refresh).toBe(false);
    expect(q.view(0)?.job).toBeUndefined();
    q.act(0, mining);
    expect(q.act(1, mining).notice).toContain('ocupada');
    q.step(2100);
    expect(q.room.cancelTrade(0)).toBe(true);
    expect(q.act(1, mining).refresh).toBe(true);
    q.step(2500);
    expect(q.room.snapshot(0).revision).toBe(2);
    expect(q.act(0, mining).notice).toContain('agotada');
    q.restart();
    for (const seat of [0, 1] as const) {
      const own = q.read(seat);
      expect(own.skills[seat].xp.mining).toBe(1);
      expect(own.skills[1 - seat].xp.mining).toBe(0);
      expect(countItem(own.packs[seat], 'copper')).toBe(1);
      expect(own.veins.village.charges).toBe(0);
      expect(q.view(seat)?.job).toBeUndefined();
    }
    q.go('village');
    expect(q.act(0, mining).notice).toContain('agotada');
    q.step(83500);
    expect(q.act(0, mining).refresh).toBe(true);
  });
  it('does not transfer a reservation on hero change or after movement', () => {
    const q = setup();
    q.go('village');
    q.act(0, mining);
    q.room.command(0, { type: 'select', index: 2 });
    q.step(3000);
    q.act(1, mining);
    q.room.command(1, { type: 'go', tile: { x: 23, y: 16 } });
    q.step(3000);
    expect(q.room.snapshot(0).revision).toBe(0);
    expect(q.view(0)?.busy).toEqual([]);
    expect(q.view(0)?.job).toBeUndefined();
  });
  it('preserves two fishers and never awards a second trout on a retry', () => {
    const q = setup();
    q.go('river');
    q.room.command(1, { type: 'go', tile: { x: 37, y: 14 } });
    q.step(600);
    q.act(0, { type: 'start', site: 'river' });
    q.act(1, { type: 'start', site: 'river2' });
    expect(q.view(1)?.job?.until).toBe(0);
    for (let i = 0; i < 110; i++) {
      q.step(50);
      for (const seat of [0, 1] as const)
        if (q.view(seat)?.job?.phase === 'bite') {
          expect(q.act(seat, { type: 'reel' }).changed).toBe(true);
          expect(q.act(seat, { type: 'reel' }).changed).toBe(false);
        }
    }
    for (const seat of [0, 1] as const)
      expect(countItem(q.read(seat).packs[seat], 'trout')).toBe(1);
  });
  it('spends ingredients and eats at most once per revision, restores meal time and progress after restart', () => {
    const initial = new RoomLoot();
    initial.forTrade(1).packs[1][4] = stack('trout', 3);
    const q = setup(initial);
    const craft = { type: 'craft', recipe: 'roast' };
    expect(q.act(1, craft).changed).toBe(false);
    q.go('fire');
    expect(q.act(1, craft).changed).toBe(true);
    expect(q.act(1, craft, 0).changed).toBe(false);
    q.act(1, craft);
    const eat = { type: 'eat', food: 'roast' };
    expect(q.act(1, eat).changed).toBe(true);
    expect(q.act(1, eat, 2).changed).toBe(false);
    q.restart();
    expect(q.read(1).skills[1]).toMatchObject({
      xp: { cooking: 2 },
      meal: { id: 'roast', until: 307000 },
    });
    expect(countItem(q.read(1).packs[1], 'roast')).toBe(1);
    expect(q.read(0).skills[1].meal).toBeUndefined();
  });
  it('shares exactly one stew via the ground and saves both private inventories', () => {
    const initial = new RoomLoot();
    initial.forTrade(0).packs[0][3] = stack('trout');
    initial.forTrade(0).packs[0][4] = stack('ham');
    const q = setup(initial);
    q.go('fire');
    expect(q.act(0, { type: 'craft', recipe: 'stew' }).changed).toBe(true);
    const ground = { side: 'ground', id: 0, tile: { x: 43, y: 11 } };
    const slot = q.read(0).packs[0].findIndex((s) => s?.id === 'stew');
    expect(
      q.room.inventory(0, 1, {
        type: 'move',
        from: { side: 'pack', id: 0 },
        slot,
        item: 'stew',
        count: 1,
        to: ground,
      }),
    ).toBe('ok');
    expect(
      q.room.inventory(1, 2, { type: 'gather', from: ground, to: { side: 'pack', id: 1 } }),
    ).toBe('ok');
    q.restart();
    expect(countItem(q.read(0).packs[0], 'stew')).toBe(1);
    expect(countItem(q.read(1).packs[1], 'stew')).toBe(1);
    expect(q.read(1).ground).toEqual({});
    expect(q.read(1).skills[1].xp.cooking).toBe(0);
  });
  it('applies meal regeneration per hero and respects expiration after a floor change', () => {
    const town = new Training([]);
    town.setMeals([{ id: 'stew', until: 4000 }]);
    const hero = town.hero;
    hero.hp = 80;
    hero.mp = 20;
    town.updateParty(1000, [{ battle: town, id: 0, tile: { x: 2, y: 2 }, reserved: null }], 1000);
    expect([hero.hp, hero.mp]).toEqual([88, 25]);
    const cave = new Training(
      [
        { x: 20, y: 20 },
        { x: 40, y: 20 },
      ],
      'cave',
      town,
    );
    cave.select(1);
    cave.hero.hp = 80;
    cave.hero.mp = 20;
    cave.updateParty(1000, [{ battle: cave, id: 0, tile: { x: 2, y: 2 }, reserved: null }], 4000);
    expect([hero.hp, hero.mp]).toEqual([94, 29]);
    expect([cave.hero.hp, cave.hero.mp]).toEqual([86, 24]);
  });
});
