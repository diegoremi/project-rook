import { describe, expect, it } from 'vitest';
import { DragonAggro } from '../src/explore/dragon-aggro';
import { dragonStats } from '../src/explore/dragons';
import { Training } from '../src/explore/training';

const tile = (x: number) => ({ x, y: 16 });
const home = tile(10);
const player = (id: number, x: number) => ({ id, tile: tile(x) });
const open = () => true;
const wall = (x: number) => x !== 12;

describe('Dragon attention', () => {
  it('detects only visible players within eight tiles and keeps a one-tile advantage on ties', () => {
    const dragon = new DragonAggro(home, 2000);
    const hero = player(0, 18);
    expect(dragon.choose(0, home, [player(1, 19), hero], wall)).toBeUndefined();
    expect(dragon.choose(50, home, [player(1, 19)], open)).toBeUndefined();
    expect(dragon.choose(100, home, [hero], open)).toBe(hero);
    const closer = player(23, 17);
    expect(dragon.choose(2100, home, [closer, hero], open)).toBe(hero);
    closer.tile = tile(4);
    expect(dragon.choose(4099, home, [closer, hero], open)).toBe(hero);
    expect(dragon.choose(4100, home, [hero, closer], open)).toBe(closer);
  });

  it('scores recent actual hits per creature and per ID, with a faster review for Magno', () => {
    const [west, east] = dragonStats.map((stats) => new DragonAggro(home, stats.reviewMs));
    const group = [player(0, 9), player(5, 12), player(72, 14)];
    for (const d of [west, east]) {
      expect(d.choose(0, home, group, open)?.id).toBe(0);
      d.hit(72, 30, 300, false);
      d.hit(72, 18, 600, false);
    }
    east.hit(72, 1, 1200, false);
    expect(east.choose(1499, home, group, open)?.id).toBe(0);
    expect(east.choose(1500, home, group, open)?.id).toBe(72);
    expect(west.choose(2000, home, group, open)?.id).toBe(0);
    // Past damage has expired. Distance matters again.
    expect(east.choose(3000, home, group, open)?.id).toBe(0);
    west.hit(72, 1, 3500, false);
    expect(west.choose(4000, home, group, open)?.id).toBe(0);
  });

  it('holds a successful provocation for 2.5 seconds, then considers damage during that time', () => {
    const dragon = new DragonAggro(home, 2000);
    const group = [player(9, 11), player(2, 9)];
    dragon.choose(0, home, group, open);
    dragon.hit(2, 0, 50, true);
    expect(dragon.choose(50, home, group, open)?.id).toBe(9);
    dragon.hit(2, 42, 100, true);
    expect(dragon.choose(100, home, group, open)?.id).toBe(2);
    dragon.hit(9, 30, 150, false);
    expect(dragon.choose(2599, home, group, open)?.id).toBe(2);
    expect(dragon.choose(2600, home, group, open)?.id).toBe(9);
  });

  it('breaks a taunt behind a wall, retargets immediately and forgets a departing attacker', () => {
    const dragon = new DragonAggro(home, 2000);
    const group = [player(9, 9), player(2, 11)];
    dragon.hit(2, 42, 0, true);
    expect(dragon.choose(0, home, group, open)?.id).toBe(2);
    group[1].tile = tile(13);
    expect(dragon.choose(50, home, group, wall)?.id).toBe(9);
    expect(dragon.choose(100, home, group, open)?.id).toBe(9);
    dragon.hit(2, 100, 200, false);
    dragon.forget(2);
    expect(dragon.choose(2050, home, group, open)?.id).toBe(9);
    dragon.forget(9);
    expect(dragon.focus).toBeUndefined();
  });

  it('searches only the last visible tile for 2.4 seconds and respects the home boundary', () => {
    const dragon = new DragonAggro(home, 2000);
    dragon.choose(0, home, [player(4, 14)], open);
    expect(dragon.choose(2399, home, [player(4, 17)], wall)).toBeUndefined();
    expect(dragon.focus).toBe(4);
    expect(dragon.lastSeen).toEqual(tile(14));
    dragon.choose(2400, home, [player(4, 17)], wall);
    expect(dragon.focus).toBeUndefined();
    dragon.choose(2450, home, [player(4, 18)], open);
    expect(dragon.choose(2500, home, [player(4, 20)], open)?.id).toBe(4);
    dragon.choose(2550, tile(19), [player(4, 21)], open);
    expect(dragon.focus).toBeUndefined();
  });
});

function fight() {
  const cave = new Training([home], 'cave');
  const seat = (id: number, x: number, vocation: number) => {
    const battle = new Training([], 'cave', undefined, open, () => 0.5, cave);
    battle.select(vocation);
    return { ...player(id, x), battle, reserved: null };
  };
  const priest = seat(20, 11, 1);
  const warrior = seat(7, 9, 0);
  const tick = (ms: number) => cave.updateParty(ms, [priest, warrior]);
  tick(50);
  return { cave, priest, warrior, tick };
}

describe('Aggro on the combat timeline', () => {
  it('switches on impact, leaves the announced cone intact and redirects the next claw', () => {
    const { cave, priest, warrior, tick } = fight();
    const warning = cave.breaths[0].tiles;
    expect(warrior.battle.cast(2, warrior.tile, 0)).toBeNull();
    tick(100);
    expect(cave.dragonFocus(0)).toBe(priest.id);
    tick(50);
    const frame = priest.battle.snapshot();
    expect(frame.aggro).toEqual([warrior.id]);
    expect(warrior.battle.snapshot(frame).aggro).toEqual(frame.aggro);
    expect(cave.breaths[0].tiles).toEqual(warning);
    tick(750);
    expect(priest.battle.hero.hp).toBeLessThan(priest.battle.hero.maxHp);
    expect(warrior.battle.hero.hp).toBe(warrior.battle.hero.maxHp);
    tick(600);
    expect(cave.drainDragonEvents()).toContainEqual({
      type: 'melee',
      source: 0,
      victim: warrior.id,
    });
  });

  it.each([0, 28])('credits the shooter after %i damage is absorbed', (absorbed) => {
    const { cave, priest, warrior: archer, tick } = fight();
    archer.battle.select(3);
    cave.targets[0].absorb = absorbed;
    cave.targets[0].shieldMs = 1000;
    expect(archer.battle.cast(0, archer.tile, 0)).toBeNull();
    tick(1900);
    expect(cave.dragonFocus(0)).toBe(priest.id);
    tick(50);
    expect(cave.dragonFocus(0)).toBe(absorbed ? priest.id : archer.id);
  });

  it('drops the target even when frozen and starts without a focus on respawn', () => {
    const { cave, warrior, priest, tick } = fight();
    warrior.battle.select(2);
    expect(warrior.battle.cast(2, warrior.tile, 0)).toBeNull();
    tick(300);
    expect(cave.dragonFrozen(0)).toBe(true);
    priest.tile = tile(21);
    tick(50);
    expect(cave.dragonFocus(0)).toBe(warrior.id);
    cave.restoreRespawn(0, 200);
    expect(cave.snapshot().aggro).toEqual([null]);
    warrior.tile = tile(21);
    tick(300);
    expect(cave.dragonMode(0)).toBe('patrol');
    expect(cave.dragonFocus(0)).toBeUndefined();
  });

  it('preserves ID zero and tolerates older frames without an aggro field', () => {
    const solo = new Training([home], 'cave');
    solo.update(50, tile(9));
    const client = new Training([home], 'cave');
    const frame = JSON.parse(JSON.stringify(solo.snapshot()));
    client.display(frame, solo.hero);
    expect(client.dragonFocus(0)).toBe(0);
    delete frame.aggro;
    client.display(frame, solo.hero);
    expect(client.dragonFocus(0)).toBeUndefined();
    expect(new Training([]).snapshot().aggro).toBeUndefined();
  });
});
