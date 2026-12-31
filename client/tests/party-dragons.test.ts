import { describe, expect, it, vi } from 'vitest';
import { Dragons, type DragonPlayer } from '../src/explore/dragons';

function cave() {
  const targets = [10, 37].map((x) => ({ tile: { x, y: 16 }, hp: 260, maxHp: 260, respawnMs: 0 }));
  const dragons = new Dragons(
    targets,
    () => {
      throw new Error('A shared attack must only use the victim’s damage handler');
    },
    () => true,
  );
  return { dragons, targets };
}

function player(id: number, x: number, y = 16, ward = 0): DragonPlayer {
  return {
    id,
    tile: { x, y },
    reserved: null,
    hurt: vi.fn((raw) => {
      const absorbed = Math.min(raw, ward);
      ward -= absorbed;
      return { damage: raw - absorbed, absorbed };
    }),
  };
}

describe('Two players in the same lair', () => {
  it('aims at the nearest player, locks the cone and hits everyone still inside exactly once', () => {
    const { dragons } = cave();
    const warrior = player(0, 11, 16, 32);
    const priest = player(1, 9, 18);
    dragons.updateParty(0, [priest, warrior]);
    const [warning] = dragons.breaths(0);
    expect(warning.tiles).toContainEqual(warrior.tile);
    expect(warning.tiles).not.toContainEqual(priest.tile);
    priest.tile = { x: 14, y: 16 };
    dragons.updateParty(950, [warrior, priest]);
    dragons.updateParty(950, [warrior, priest]);
    expect(dragons.drain()).toEqual([
      { type: 'breath', source: 0, tiles: warning.tiles },
      { type: 'damage', source: 0, victim: 0, damage: 0, absorbed: 24 },
      { type: 'damage', source: 0, victim: 1, damage: 24, absorbed: 0 },
    ]);
    dragons.updateParty(1550, [priest, warrior]);
    expect(dragons.drain()).toEqual([
      { type: 'melee', source: 0, victim: 0 },
      { type: 'damage', source: 0, victim: 0, damage: 6, absorbed: 8 },
    ]);
    expect(priest.hurt).toHaveBeenCalledTimes(1);
  });

  it('breaks ties in roster order, keeps the same opponent and switches after a disconnect', () => {
    const { dragons } = cave();
    const first = player(22, 11);
    const second = player(3, 9);
    dragons.updateParty(0, [first, second]);
    expect(dragons.breaths(0)[0].tiles).toContainEqual(first.tile);
    dragons.updateParty(950, [second, first]);
    dragons.updateParty(1550, [second, first]);
    expect(dragons.drain()).toContainEqual({ type: 'melee', source: 0, victim: 22 });
    dragons.updateParty(3100, [second]);
    expect(dragons.drain()).toEqual([
      { type: 'melee', source: 0, victim: 3 },
      { type: 'damage', source: 0, victim: 3, damage: 14, absorbed: 0 },
    ]);
  });

  it('shares one Magno fire field and evaluates each player independently on every burn tick', () => {
    const { dragons } = cave();
    const party = [player(0, 34), player(1, 32)];
    dragons.updateParty(0, party);
    dragons.updateParty(1200, party);
    expect(dragons.drain().map((e) => e.type)).toEqual(['breath', 'damage', 'damage']);
    dragons.updateParty(1800, party);
    expect(dragons.drain()).toEqual([
      { type: 'burn', source: 1, tiles: party.map((p) => p.tile) },
      { type: 'damage', source: 1, victim: 0, damage: 8, absorbed: 0 },
      { type: 'damage', source: 1, victim: 1, damage: 8, absorbed: 0 },
    ]);
    party[1].tile = { x: 32, y: 23 };
    dragons.updateParty(2400, party);
    expect(dragons.drain().filter((e) => e.type === 'damage')).toEqual([
      { type: 'damage', source: 1, victim: 0, damage: 8, absorbed: 0 },
    ]);
  });

  it('never respawns or walks onto either player or their reserved step', () => {
    const { dragons, targets } = cave();
    const warrior = player(0, 10);
    warrior.reserved = { x: 9, y: 15 };
    const priest = player(1, 9);
    priest.reserved = { x: 9, y: 17 };
    dragons.sleep(0, 0, 100);
    dragons.updateParty(100, [warrior, priest]);
    expect(targets[0].tile).toEqual({ x: 10, y: 15 });
    warrior.tile = { x: 14, y: 15 };
    warrior.reserved = { x: 13, y: 15 };
    priest.tile = { x: 20, y: 16 };
    priest.reserved = { x: 11, y: 15 };
    for (let now = 150; now <= 4000; now += 50) {
      dragons.updateParty(now, [warrior, priest]);
      expect([warrior.tile, warrior.reserved, priest.tile, priest.reserved]).not.toContainEqual(
        targets[0].tile,
      );
    }
    expect(targets[0].tile).not.toEqual({ x: 10, y: 15 });
  });

  it('leaves no ghost victim if everyone goes upstairs during a cast and respawns normally', () => {
    const { dragons } = cave();
    const hero = player(0, 13);
    dragons.updateParty(0, [hero]);
    dragons.updateParty(950, []);
    expect(dragons.drain().map((e) => e.type)).toEqual(['breath']);
    expect(hero.hurt).not.toHaveBeenCalled();
    dragons.sleep(0, 950, 100);
    dragons.updateParty(1050, []);
    expect(dragons.drain()).toEqual([{ type: 'respawn', source: 0 }]);
    expect(dragons.mode(0)).toBe('patrol');
  });
});
