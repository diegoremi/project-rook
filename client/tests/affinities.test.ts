import { describe, expect, it, vi } from 'vitest';
import { FREEZE_MS, Training } from '../src/explore/training';

// Both targets are one tile away and fit in the same arrow shower.
const tiles = [
  { x: 7, y: 5 },
  { x: 8, y: 5 },
];
const hero = { x: 7, y: 6 };
const flight = 265;
const cave = (roll: () => number) => new Training(tiles, 'cave', undefined, undefined, roll);
const hits = (battle: Training) => battle.drain().filter((event) => event.type === 'hit');

describe.each([0, 1])('Dragon %i affinities', (target) => {
  it.each([
    { roll: 0.2999, critical: true, amount: 105 },
    { roll: 0.3, critical: false, amount: 70 },
  ])('doubles ice damage and preserves freeze with roll $roll', ({ roll, critical, amount }) => {
    const battle = cave(() => roll);
    battle.select(2);
    const dragon = battle.targets[target];
    expect(battle.cast(2, hero, target)).toBeNull();
    battle.update(flight, hero);
    expect(hits(battle)).toMatchObject([{ id: 'ice', target, affinity: 'weak', critical, amount }]);
    expect(dragon.hp).toBe(dragon.maxHp - amount);
    battle.update(FREEZE_MS - 1, hero);
    expect(battle.dragonFrozen(target)).toBe(true);
    battle.update(1, hero);
    expect(battle.dragonFrozen(target)).toBe(false);
  });

  it('resists fire without rolling for a critical hit', () => {
    const roll = vi.fn(() => 0);
    const battle = cave(roll);
    battle.select(2);
    expect(battle.cast(1, hero, target)).toBeNull();
    battle.update(flight, hero);
    expect(hits(battle)).toMatchObject([
      { id: 'fire', target, affinity: 'resistant', critical: false, amount: 3 },
    ]);
    expect(battle.targets[target].hp).toBe(battle.targets[target].maxHp - 3);
    expect(roll).not.toHaveBeenCalled();
  });
});

describe('Critical hits', () => {
  it.each([
    [0, 0, 'slash', 48],
    [0, 2, 'whirl', 66],
    [1, 0, 'light', 42],
    [2, 0, 'arcane', 44],
    [3, 0, 'arrow', 45],
  ] as const)(
    'applies the neutral critical multiplier to class %i slot %i (%s)',
    (member, slot, id, amount) => {
      const battle = cave(() => 0.09);
      battle.select(member);
      expect(battle.cast(slot, hero, 0)).toBeNull();
      battle.update(flight, hero);
      expect(hits(battle)[0]).toMatchObject({ id, affinity: 'neutral', critical: true, amount });
    },
  );

  it('never rolls a critical on a heal or a shield', () => {
    const roll = vi.fn(() => 0);
    const battle = cave(roll);
    battle.select(1);
    battle.hero.hp = 10;
    expect(battle.cast(1, hero, -1)).toBeNull();
    expect(battle.cast(2, hero, -1)).toBeNull();
    battle.update(flight, hero);
    expect(battle.hero.hp).toBe(70);
    expect(battle.hero.absorb).toBe(32);
    expect(roll).not.toHaveBeenCalled();
  });

  it('rolls separately for each living victim at impact with the neutral 10% threshold', () => {
    const roll = vi.fn(() => 0.1).mockReturnValueOnce(0.0999);
    const battle = cave(roll);
    battle.select(3);
    expect(battle.cast(1, hero, 0)).toBeNull();
    battle.update(649, hero);
    expect(roll).not.toHaveBeenCalled();
    battle.update(1, hero);
    expect(hits(battle)).toMatchObject([
      { target: 0, affinity: 'neutral', critical: true, amount: 63 },
      { target: 1, affinity: 'neutral', critical: false, amount: 42 },
    ]);
    expect(roll).toHaveBeenCalledTimes(2);
  });

  it('caps a lethal critical and skips invalid casts and later hits on a dead target', () => {
    const roll = vi.fn(() => 0);
    const battle = cave(roll);
    battle.select(2);
    battle.targets[0].hp = 80;
    expect(battle.cast(2, hero, -1)).toBeTruthy();
    expect(battle.cast(2, hero, 0)).toBeNull();
    expect(battle.cast(0, hero, 0)).toBeNull();
    battle.update(flight, hero);
    expect(hits(battle)).toMatchObject([{ id: 'ice', critical: true, amount: 80 }]);
    expect(battle.targets[0].hp).toBe(0);
    expect(battle.drainDragonEvents()).toMatchObject([{ type: 'defeat', source: 0 }]);
    expect(roll).toHaveBeenCalledOnce();
  });

  it('keeps training dummies neutral for both elements', () => {
    const roll = vi.fn(() => 0.1).mockReturnValueOnce(0);
    const battle = new Training(tiles, 'surface', undefined, undefined, roll);
    battle.select(2);
    expect(battle.cast(1, hero, 0)).toBeNull();
    expect(battle.cast(2, hero, 0)).toBeNull();
    battle.update(flight, hero);
    expect(hits(battle)).toMatchObject([
      { id: 'fire', affinity: 'neutral', critical: true, amount: 93 },
      { id: 'ice', affinity: 'neutral', critical: false, amount: 35 },
    ]);
  });
});
