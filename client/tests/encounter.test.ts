import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { Encounter } from '../src/explore/encounter';
import { practice, spawn, terrain } from '../src/explore/havenreach';
import { Motion } from '../src/explore/motion';

function setup() {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
  onTestFinished(() => {
    random.mockRestore();
  });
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
        victims.map((target) => ({
          type: 'hit',
          id,
          target,
          amount: expect.any(Number),
          critical: false,
          affinity: 'neutral',
        })),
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

describe('Approaching moving dragons', () => {
  function cave() {
    const walls = new Set<string>();
    const open = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < 18 && y < 12 && !walls.has(x + ',' + y);
    const motion = new Motion({ x: 2, y: 5 }, open);
    const encounter = new Encounter(
      motion,
      [
        { x: 1, y: 3 },
        { x: 12, y: 5 },
      ],
      'cave',
      undefined,
      open,
    );
    const { battle } = encounter;
    // Script patrol steps independently of the dragon's decision timer.
    const simulation = vi.spyOn(battle, 'update').mockImplementation(() => {});
    return { encounter, battle, simulation, motion, enemy: battle.targets[1], walls };
  }

  it('finishes only the reserved step, then shoots the selected approaching dragon exactly once', () => {
    const { encounter, battle, simulation, motion, enemy } = cave();
    encounter.select(3);
    expect(encounter.request(0, 1)).toBeNull();
    expect(motion.target).toEqual({ x: 6, y: 5 });
    encounter.update(100);
    expect(simulation).toHaveBeenLastCalledWith(100, { x: 2, y: 5 }, { x: 3, y: 5 });
    enemy.tile = { x: 9, y: 5 };
    encounter.update(20);
    expect(motion.target).toEqual({ x: 3, y: 5 });
    expect(motion.progress).toBeCloseTo(0.6);
    expect(battle.drain()).toEqual([]);
    encounter.update(120);
    encounter.update(800);
    expect(motion.tile).toEqual({ x: 3, y: 5 });
    expect(motion.target).toBeNull();
    expect(motion.moving).toBe(false);
    expect(battle.drain()).toMatchObject([{ type: 'cast', target: 1, id: 'arrow' }]);
  });

  it('reroutes when a dragon sidesteps, without resetting a valid route each frame', () => {
    const { encounter, battle, motion, enemy } = cave();
    const go = vi.spyOn(motion, 'goTo');
    encounter.request(0, 1);
    expect(motion.target).toEqual({ x: 11, y: 5 });
    encounter.update(100);
    enemy.tile = { x: 9, y: 8 };
    for (let frame = 0; frame < 5; frame++) encounter.update(10);
    expect(go).toHaveBeenCalledTimes(2);
    expect(motion.progress).toBeCloseTo(0.75);
    expect(motion.target).not.toEqual({ x: 11, y: 5 });
    encounter.update(2500);
    expect(Math.max(Math.abs(motion.tile.x - 9), Math.abs(motion.tile.y - 8))).toBe(1);
    expect(battle.drain()).toMatchObject([{ type: 'cast', id: 'slash', target: 1 }]);
  });

  it('finds another path if a step becomes blocked after planning', () => {
    const { encounter, battle, motion, walls } = cave();
    encounter.request(0, 1);
    encounter.update(100);
    walls.add('4,5');
    encounter.update(101);
    expect(motion.tile).toEqual({ x: 3, y: 5 });
    expect(motion.target).not.toBeNull();
    for (let frame = 0; frame < 40 && motion.target; frame++) {
      encounter.update(100);
      expect(motion.tile).not.toEqual({ x: 4, y: 5 });
    }
    expect(battle.drain()).toMatchObject([{ type: 'cast', id: 'slash', target: 1 }]);
  });

  it('repositions for an unobstructed shot even if the target is already in range', () => {
    const { encounter, battle, motion, walls, enemy } = cave();
    enemy.tile = { x: 7, y: 5 };
    walls.add('4,5');
    encounter.select(3);
    expect(encounter.request(0, 1)).toBeNull();
    expect(battle.drain()).toEqual([]);
    expect(motion.target).not.toBeNull();
    encounter.update(2000);
    expect(battle.hasSight(motion.tile, enemy.tile)).toBe(true);
    expect(battle.drain()).toMatchObject([{ type: 'cast', id: 'arrow', target: 1 }]);
  });

  it('cancels the remaining route if the selected dragon dies before arrival', () => {
    const { encounter, battle, motion, enemy } = cave();
    encounter.request(0, 1);
    encounter.update(100);
    enemy.hp = 0;
    expect(encounter.update(10)).toMatch(/caído/);
    expect(motion.target).toBeNull();
    encounter.update(1000);
    expect(motion.tile).toEqual({ x: 3, y: 5 });
    expect(battle.drain()).toEqual([]);
  });
});
