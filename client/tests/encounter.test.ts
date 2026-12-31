import { describe, expect, it } from 'vitest';
import { Encounter } from '../src/explore/encounter';
import { practice, spawn, terrain } from '../src/explore/havenreach';
import { Motion } from '../src/explore/motion';

function setup() {
  const motion = new Motion(spawn, (x, y) => terrain.canStandAt(x, y));
  const encounter = new Encounter(
    motion,
    practice.map((p) => p.tile),
  );
  return { encounter, motion, battle: encounter.battle };
}

describe('Havenreach practice field', () => {
  it('places the main dummy first and blocks all three target tiles', () => {
    const { motion } = setup();
    expect(practice.map((p) => p.frame)).toEqual([0, 1, 1]);
    expect(practice[0].tile).toEqual({ x: 26, y: 14 });
    for (const { tile } of practice) {
      expect(terrain.canStandAt(tile.x, tile.y)).toBe(false);
      expect(motion.goTo(tile.x, tile.y)).toBe(false);
    }
  });

  it.each([
    { slot: 0, id: 'slash', target: 0, victims: [0] },
    { slot: 2, id: 'whirl', target: -1, victims: [0, 1, 2] },
  ])(
    'walks from spawn and faces north before casting $id once',
    ({ slot, id, target, victims }) => {
      const { encounter, motion, battle } = setup();
      expect(encounter.request(slot)).toBeNull();
      expect(motion.target).toEqual({ x: 26, y: 15 });
      encounter.update(100);
      expect(battle.drain()).toEqual([]);
      expect(battle.remaining(slot)).toBe(0);

      expect(encounter.update(1000)).toBeNull();
      expect(motion.tile).toEqual({ x: 26, y: 15 });
      expect(motion.facing).toEqual({ x: 0, y: -1 });
      expect(battle.drain()).toEqual([{ type: 'cast', id, target, delay: 110 }]);
      encounter.update(110);
      expect(battle.drain()).toEqual(
        victims.map((target) => ({ type: 'hit', id, target, amount: expect.any(Number) })),
      );
    },
  );

  it.each(['cancel', 'switch'])('abandons a pending attack mid-step on %s', (action) => {
    const { encounter, battle, motion } = setup();
    expect(encounter.request(0)).toBeNull();
    encounter.update(100);
    expect(motion.moving).toBe(true);
    if (action === 'cancel') encounter.cancel();
    else encounter.select(2);
    expect(motion.target).toBeNull();
    encounter.update(2000);
    expect(motion.tile).not.toEqual({ x: 26, y: 15 });
    expect(battle.drain()).toEqual([]);
  });

  it('fires at a selected side target from spawn without walking or provoking a counter', () => {
    const { encounter, motion, battle } = setup();
    encounter.select(3);
    expect(encounter.request(0, 1)).toBeNull();
    expect(motion.target).toBeNull();
    expect(motion.facing).toEqual({ x: 1, y: -1 });
    encounter.update(2000);
    expect(motion.tile).toEqual(spawn);
    expect(battle.drain()).toMatchObject([
      { type: 'cast', id: 'arrow', target: 1 },
      { type: 'hit', id: 'arrow', target: 1 },
    ]);
  });
});
