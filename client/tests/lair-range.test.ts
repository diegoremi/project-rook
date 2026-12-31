import { describe, expect, it } from 'vitest';
import { Encounter } from '../src/explore/encounter';
import { cavern, lairs } from '../src/explore/havenreach';
import { Motion } from '../src/explore/motion';
import { ALLY, Training } from '../src/explore/training';

const open = (x: number, y: number) => cavern.terrain.canStandAt(x, y);
const tile = (x: number) => ({ x, y: 16 });

describe('Attacking from the safe corridor', () => {
  it.each([
    { target: 0, outside: 21, edge: 20, dragon: 16 },
    { target: 1, outside: 26, edge: 27, dragon: 31 },
  ])(
    'walks into lair $target before firing at a returning dragon',
    ({ target, outside, edge, dragon }) => {
      const motion = new Motion(tile(outside), open);
      const encounter = new Encounter(motion, lairs, 'cave', undefined, open);
      encounter.select(3);
      const { battle } = encounter;
      battle.targets[target].tile = tile(dragon);

      // Both arrow types already reach the monster, but the dragon cannot fight back here.
      expect(battle.cast(0, motion.tile, target)).toBeTruthy();
      expect(battle.cast(1, motion.tile, target)).toBeTruthy();
      expect(battle.hero.mp).toBe(battle.hero.maxMp);
      expect(battle.remaining(1)).toBe(0);
      expect(encounter.request(0, target)).toBeNull();
      expect(motion.target).toEqual(tile(edge));
      encounter.update(100);
      expect(battle.drain()).toEqual([]);
      expect(battle.remaining(0)).toBe(0);
      encounter.update(100);
      expect(motion.tile).toEqual(tile(edge));
      expect(battle.drain()).toMatchObject([{ type: 'cast', id: 'arrow', target }]);

      // A legal shot remains in flight when the archer retreats.
      expect(motion.goTo(outside, 16)).toBe(true);
      encounter.update(200);
      expect(motion.tile).toEqual(tile(outside));
      expect(battle.drain()).toEqual([]);
      encounter.update(300);
      expect(battle.drain()).toMatchObject([{ type: 'hit', id: 'arrow', target }]);
    },
  );

  it('does not let a self-centered attack hit across the territory boundary', () => {
    const battle = new Training(lairs, 'cave', undefined, open);
    battle.targets[0].tile = tile(20);
    expect(battle.cast(2, tile(21), 0)).toBeTruthy();
    expect(battle.hero.mp).toBe(battle.hero.maxMp);
    expect(battle.remaining(2)).toBe(0);
    expect(battle.drain()).toEqual([]);
  });

  it('can still approach and heal an ally from outside either lair', () => {
    const motion = new Motion(tile(23), open);
    const encounter = new Encounter(motion, lairs, 'cave', undefined, open);
    encounter.select(1);
    const { hero } = new Training([]);
    hero.hp -= 40;
    encounter.battle.ally = { tile: tile(17), hero, selected: 0 };
    expect(encounter.request(1, ALLY)).toBeNull();
    expect(motion.target).toEqual(tile(22));
    encounter.update(200);
    expect(motion.tile).toEqual(tile(22));
    expect(hero.hp).toBe(hero.maxHp);
  });
});
