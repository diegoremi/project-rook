import { describe, expect, it } from 'vitest';
import { spawn, terrain } from '../src/explore/havenreach';
import { Motion, type Tile } from '../src/explore/motion';

const walkable = (x: number, y: number) => terrain.canStandAt(x, y);

describe('Havenreach exploration map', () => {
  it('matches the illustration and leaves space around the edges', () => {
    expect(terrain.getWidth()).toBe(48);
    expect(terrain.getHeight()).toBe(32);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 48; x++) {
        if (x === 0 || x === 47 || y < 2 || y > 29) expect(walkable(x, y)).toBe(false);
      }
    }
  });

  it('leaves all eight directions open at the crossroads', () => {
    for (let y = spawn.y - 1; y <= spawn.y + 1; y++) {
      for (let x = spawn.x - 1; x <= spawn.x + 1; x++) expect(walkable(x, y)).toBe(true);
    }
  });

  it('crosses the river on the bridge and blocks both rails', () => {
    for (let x = 33; x <= 36; x++) {
      expect(walkable(x, 15)).toBe(false);
      expect(walkable(x, 16)).toBe(true);
      expect(walkable(x, 17)).toBe(false);
    }
  });

  it('blocks buildings, fences, rocks, trees and water', () => {
    for (const [x, y] of [
      [14, 12], // Cottage roof
      [41, 23], // Watermill
      [11, 16], // Garden fence
      [7, 19], // Boulder
      [17, 20], // Oak
      [6, 25], // Pond
      [35, 19], // River
    ]) {
      expect(walkable(x, y)).toBe(false);
    }
  });

  it.each([
    ['tower steps', 23, 4],
    ['western trail', 10, 4],
    ['windmill', 5, 9],
    ['ruins', 28, 10],
    ['eastern camp', 41, 10],
    ['watermill path', 43, 26],
    ['pond trail', 2, 27],
    ['pier', 8, 25],
  ] satisfies [string, number, number][])('walks from spawn to the %s', (_, x, y) => {
    const walker = new Motion(spawn, walkable);
    expect(walker.goTo(x, y)).toBe(true);
    walker.update(60_000);
    expect(walker.tile).toEqual({ x, y });
  });

  it('has no pockets that require cutting a diagonal corner to enter', () => {
    const queue: Tile[] = [spawn];
    const reached = new Set<number>();
    for (const { x, y } of queue) {
      const index = y * terrain.getWidth() + x;
      if (!walkable(x, y) || reached.has(index)) continue;
      reached.add(index);
      queue.push({ x: x - 1, y }, { x: x + 1, y }, { x, y: y - 1 }, { x, y: y + 1 });
    }
    for (let y = 0; y < terrain.getHeight(); y++) {
      for (let x = 0; x < terrain.getWidth(); x++) {
        if (walkable(x, y))
          expect(reached.has(y * terrain.getWidth() + x), `(${x}, ${y})`).toBe(true);
      }
    }
  });
});
