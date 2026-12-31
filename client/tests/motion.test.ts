import { describe, expect, it } from 'vitest';
import { distance, hasSight, Motion } from '../src/explore/motion';

const spawn = { x: 2, y: 2 };
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < 7 && y < 7;

describe('Tile interaction range and visibility', () => {
  it('counts diagonal steps once, regardless of direction', () => {
    const target = { x: 0, y: 5 };
    expect(distance(spawn, target)).toBe(3);
    expect(distance(target, spawn)).toBe(3);
    expect(distance(spawn, spawn)).toBe(0);
  });

  it('blocks sight through either side of a diagonal corner and at the destination', () => {
    const target = { x: 4, y: 4 };
    expect(hasSight(spawn, target, inside)).toBe(true);
    for (const [wallX, wallY] of [
      [2, 3],
      [3, 2],
      [4, 4],
    ]) {
      const open = (x: number, y: number) => x !== wallX || y !== wallY;
      expect(hasSight(spawn, target, open)).toBe(false);
    }
  });
});

describe('Exploration movement', () => {
  it.each([
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
    [1, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
  ])('takes one full step for a brief tap (%i, %i)', (dx, dy) => {
    const motion = new Motion(spawn, inside);
    const duration = dx && dy ? 300 : 200;
    motion.steer(dx, dy);
    motion.steer(0, 0);
    motion.update(duration / 2);
    expect(motion.moving).toBe(true);
    expect(motion.tile).toEqual(spawn);
    expect(motion.facing).toEqual({ x: dx, y: dy });
    expect(motion.progress).toBe(0.5);
    expect(motion.position).toEqual({ x: 2 + dx / 2, y: 2 + dy / 2 });
    motion.update(duration / 2 - 1);
    expect(motion.tile).toEqual(spawn);
    motion.update(1);
    expect(motion.tile).toEqual({ x: 2 + dx, y: 2 + dy });
    expect(motion.moving).toBe(false);
    motion.update(1000);
    expect(motion.position).toEqual(motion.tile);
    expect(motion.tile).toEqual({ x: 2 + dx, y: 2 + dy });
  });

  it('consumes leftover frame time and finishes the current step on release', () => {
    const motion = new Motion(spawn, inside);
    motion.steer(1, 0);
    motion.update(450);
    expect(motion.tile).toEqual({ x: 4, y: 2 });
    expect(motion.position).toEqual({ x: 4.25, y: 2 });
    motion.steer(0, 0);
    motion.update(400);
    expect(motion.tile).toEqual({ x: 5, y: 2 });
    expect(motion.moving).toBe(false);
  });

  it('reads a chord as one diagonal and releasing it adds no cardinal step', () => {
    const motion = new Motion(spawn, inside);
    motion.steer(0, -1);
    motion.steer(1, -1);
    motion.update(150);
    motion.steer(1, 0);
    motion.steer(0, 0);
    motion.update(600);
    expect(motion.tile).toEqual({ x: 3, y: 1 });
  });

  it('keeps a short tap made during a step without changing direction mid-tile', () => {
    const motion = new Motion(spawn, inside);
    motion.steer(1, 0);
    motion.update(100);
    motion.steer(0, -1);
    motion.steer(0, 0);
    motion.update(100);
    expect(motion.tile).toEqual({ x: 3, y: 2 });
    motion.update(200);
    expect(motion.tile).toEqual({ x: 3, y: 1 });
  });

  it('turns at obstructions and stops at the edge of the map', () => {
    const motion = new Motion(spawn, (x, y) => inside(x, y) && x !== 3);
    motion.steer(1, 0);
    motion.update(500);
    expect(motion.facing).toEqual({ x: 1, y: 0 });
    expect(motion.tile).toEqual(spawn);
    motion.steer(-1, 0);
    motion.update(1000);
    expect(motion.tile).toEqual({ x: 0, y: 2 });
    expect(motion.moving).toBe(false);
  });

  it.each([
    [3, 2],
    [2, 3],
    [3, 3],
  ])('cannot cut a corner blocked at (%i, %i)', (bx, by) => {
    const motion = new Motion(spawn, (x, y) => inside(x, y) && (x !== bx || y !== by));
    motion.steer(1, 1);
    motion.update(350);
    expect(motion.tile).toEqual(spawn);
    expect(motion.moving).toBe(false);
  });

  it('rejects invalid spawns, goals and movement vectors', () => {
    const motion = new Motion(spawn, inside);
    for (const x of [0.5, -1, 8, Infinity, NaN]) {
      expect(() => new Motion({ x, y: 0 }, inside)).toThrow(RangeError);
      expect(motion.goTo(x, 0)).toBe(false);
    }
    for (const dx of [0.5, 3, -2, Infinity, NaN]) {
      motion.steer(dx, 0);
      motion.update(300);
    }
    expect(motion.tile).toEqual(spawn);
  });

  it('walks around a wall by the quickest open route, without cutting corners', () => {
    const motion = new Motion(spawn, (x, y) => inside(x, y) && (x !== 3 || y === 3));
    expect(motion.goTo(5, 2)).toBe(true);
    motion.update(200);
    expect(motion.tile).toEqual({ x: 2, y: 3 });
    motion.update(400);
    expect(motion.tile).toEqual({ x: 4, y: 3 });
    motion.update(150);
    expect(motion.position).toEqual({ x: 4.5, y: 2.5 });
    expect(motion.target).toEqual({ x: 5, y: 2 });
    motion.update(150);
    expect(motion.tile).toEqual({ x: 5, y: 2 });
    expect(motion.target).toBeNull();
  });

  it('rejects unreachable and blocked goals', () => {
    const motion = new Motion(spawn, (x, y) => inside(x, y) && x !== 3);
    expect(motion.goTo(3, 2)).toBe(false);
    expect(motion.goTo(5, 2)).toBe(false);
    motion.update(500);
    expect(motion.tile).toEqual(spawn);
    expect(motion.target).toBeNull();
  });

  it('replans from the in-flight destination, then gives priority to manual input', () => {
    const motion = new Motion(spawn, inside);
    motion.goTo(6, 2);
    motion.update(100);
    motion.goTo(3, 6);
    motion.update(200);
    expect(motion.position).toEqual({ x: 3, y: 2.5 });
    motion.steer(-1, 0);
    expect(motion.target).toBeNull();
    motion.update(200);
    motion.stop();
    motion.update(500);
    expect(motion.tile).toEqual({ x: 2, y: 3 });
  });
});
