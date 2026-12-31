import { describe, expect, it } from 'vitest';
import { cavern, map, spawn, surface, terrain } from '../src/explore/havenreach';
import { Motion, type Tile } from '../src/explore/motion';
import { readWorld, type WorldMap } from '../src/explore/tiled';
import level from '../src/explore/world/havenreach.tmj?raw';

const walkable = (x: number, y: number) => terrain.canStandAt(x, y);

describe('Havenreach exploration map', () => {
  it('matches the Tiled map dimensions and leaves space around the edges', () => {
    expect(terrain.getWidth()).toBe(map.width);
    expect(terrain.getHeight()).toBe(map.height);
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (x === 0 || x === map.width - 1 || y < 2 || y >= map.height - 2)
          expect(walkable(x, y)).toBe(false);
      }
    }
  });

  it('leaves all eight directions open at the crossroads', () => {
    for (let y = spawn.y - 1; y <= spawn.y + 1; y++) {
      for (let x = spawn.x - 1; x <= spawn.x + 1; x++) expect(walkable(x, y)).toBe(true);
    }
  });

  it('keeps the initial crossroads separate from the return trip and both exits one step south', () => {
    expect(spawn).toEqual({ x: 23, y: 16 });
    expect(surface.landing).not.toEqual(spawn);
    for (const world of [surface, cavern]) {
      const { stair, landing } = world;
      expect(landing).toEqual({ x: stair.x, y: stair.y + 1 });
      expect(world.terrain.canStandAt(landing.x, landing.y)).toBe(true);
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

// Edit a fresh copy of the real TMJ each time, reusing its loaded TSJ definitions.
function editorCopy() {
  const raw = JSON.parse(level) as Omit<WorldMap, 'tilesets'> & {
    tilesets: { source: string; firstgid: number }[];
  };
  const sources = Object.fromEntries(
    raw.tilesets.map(({ source }, i) => [source, map.tilesets[i]]),
  );
  return { raw, sources };
}

describe('Havenreach Tiled edits', () => {
  it('restores the river collision when the bridge is removed in Tiled', () => {
    const { raw, sources } = editorCopy();
    const landmarks = raw.tilesets.find((set) => set.source === 'landmarks.tsj')!;
    const bridge = landmarks.firstgid + 6;
    for (const layer of raw.layers) {
      if (layer.type === 'objectgroup') {
        layer.objects = layer.objects.filter((obj) => ((obj.gid ?? 0) & 0x0fffffff) !== bridge);
      }
    }
    expect(terrain.canStandAt(35, 16)).toBe(true);
    expect(readWorld(raw, sources).terrain.isBlocked(35, 16)).toBe(true);
  });

  it('uses a newly painted row after resizing without changing existing cells', () => {
    const { raw, sources } = editorCopy();
    const newRow = raw.height++;
    for (const layer of raw.layers) {
      if (layer.type !== 'tilelayer') continue;
      layer.height = raw.height;
      const atSpawn = layer.data[spawn.y * raw.width + spawn.x];
      layer.data.push(...Array<number>(raw.width).fill(atSpawn));
    }
    const resized = readWorld(raw, sources);
    expect(resized.terrain.getHeight()).toBe(newRow + 1);
    expect(resized.terrain.canStandAt(spawn.x, newRow)).toBe(true);
    expect(resized.terrain.isBlocked(spawn.x, newRow - 1)).toBe(true);
    expect(resized.spawn).toEqual(spawn);
  });
});
