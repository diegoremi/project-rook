import { describe, expect, it } from 'vitest';
import { readWorld } from '../src/explore/tiled';

const blocked = [{ name: 'blocked', type: 'bool', value: true }];
const sources = {
  'terrain.tsj': {
    name: 'Terrain',
    image: 'terrain.png',
    tilewidth: 32,
    tileheight: 32,
    tilecount: 3,
    tiles: [
      { id: 1, properties: blocked },
      { id: 2, properties: [{ name: 'blocked', value: false }] },
    ],
  },
  'props.tsj': {
    name: 'Props',
    image: 'props.png',
    tilewidth: 64,
    tileheight: 64,
    tilecount: 2,
    tiles: [
      {
        id: 0,
        properties: [{ name: 'depthOffset', value: -8 }],
        objectgroup: { objects: [{ x: 0, y: 32, width: 32, height: 32 }] },
      },
      {
        id: 1,
        objectgroup: {
          objects: [
            { x: 0, y: 32, width: 64, height: 32, properties: [{ name: 'passage', value: true }] },
          ],
        },
      },
    ],
  },
};
const spawn = { name: 'Spawn', point: true, x: 16, y: 16 };
const tree = { name: 'Tree', gid: 4, x: 32, y: 96, width: 64, height: 64 };

function ground(width: number) {
  return {
    type: 'tilelayer',
    name: 'Ground',
    width,
    height: 4,
    data: Array<number>(width * 4).fill(1),
  };
}

function makeMap(objects: unknown[] = [], width = 5) {
  const base = ground(width);
  const scenery = {
    type: 'objectgroup',
    name: 'Trees',
    objects: [spawn, ...objects],
    opacity: 0.8,
  };
  const map = {
    orientation: 'orthogonal',
    width,
    height: 4,
    tilewidth: 32,
    tileheight: 32,
    tilesets: [
      { firstgid: 1, source: 'terrain.tsj' },
      { firstgid: 4, source: 'props.tsj' },
    ],
    layers: [base, scenery],
  };
  return { map, base, scene: scenery };
}

describe('Tiled map import', () => {
  it('inlines external tilesets for Phaser, preserving map data and placement', () => {
    const { map } = makeMap([tree]);
    const world = readWorld(map, sources);
    expect(world.spawn).toEqual({ x: 0, y: 0 });
    expect(world.map.tilesets[0]).toEqual({ ...sources['terrain.tsj'], firstgid: 1 });
    expect(world.map.layers).toEqual(map.layers);
    expect(world.props).toEqual([
      {
        name: 'Tree',
        set: 'Props',
        frame: 0,
        x: 32,
        y: 96,
        width: 64,
        height: 64,
        depth: 88,
        opacity: 0.8,
        flipX: false,
        flipY: false,
      },
    ]);
  });

  it('keeps water and empty ground blocked below decorative overlays', () => {
    const { map, base } = makeMap();
    base.data.splice(1, 3, 2, 0, 2);
    const overlay = ground(5);
    overlay.data[3] = 3;
    map.layers.push(overlay);
    const { terrain } = readWorld(map, sources);
    expect(terrain.isBlocked(1, 0)).toBe(true);
    expect(terrain.isBlocked(2, 0)).toBe(true);
    expect(terrain.isBlocked(3, 0)).toBe(false);
  });

  it('derives paths from a placement and gives solids priority over a bridge', () => {
    const bridge = { ...tree, name: 'Bridge', gid: 5 };
    const { map, base, scene } = makeMap([tree, bridge]);
    base.data.fill(2, 10, 15);
    const { terrain } = readWorld(map, sources);
    expect(terrain.isBlocked(1, 2)).toBe(true);
    expect(terrain.isBlocked(2, 2)).toBe(false);
    expect(terrain.isBlocked(3, 2)).toBe(true);
    scene.objects = [spawn, bridge, { ...tree, x: 64 }];
    const moved = readWorld(map, sources).terrain;
    expect(moved.isBlocked(1, 2)).toBe(false);
    expect(moved.isBlocked(2, 2)).toBe(true);
    scene.objects = [spawn];
    expect(readWorld(map, sources).terrain.isBlocked(1, 2)).toBe(true);
  });

  it('applies flip flags, scaling and layer offsets to the corresponding footprint', () => {
    const { map, base, scene } = makeMap([
      { ...tree, gid: 0xc0000004, width: 128, height: 128, y: 128, x: 0 },
    ]);
    Object.assign(scene, { offsetx: 32 });
    base.data[2] = 0x80000002;
    const { terrain, props } = readWorld(map, sources);
    expect(props[0]).toMatchObject({ x: 32, flipX: true, flipY: true, depth: 112, frame: 0 });
    expect(terrain.isBlocked(3, 0)).toBe(true);
    expect(terrain.isBlocked(4, 1)).toBe(true);
    expect(terrain.isBlocked(1, 3)).toBe(false);
    expect(terrain.isBlocked(2, 0)).toBe(true);
  });

  it('honors hidden layers and objects, and clips free-standing blockers on a resized map', () => {
    const { map } = makeMap(
      [
        { ...tree, visible: false },
        { x: 272, y: 32, width: 80, height: 32, properties: blocked },
      ],
      10,
    );
    const hidden = { ...ground(10), visible: false, data: Array<number>(40).fill(2) };
    map.layers.push(hidden);
    const { terrain, props } = readWorld(map, sources);
    expect(props).toHaveLength(0);
    expect(terrain.getWidth()).toBe(10);
    expect(terrain.canStandAt(7, 1)).toBe(true);
    expect(terrain.canStandAt(8, 1)).toBe(false);
    expect(terrain.canStandAt(9, 1)).toBe(false);
    expect(terrain.canStandAt(9, 0)).toBe(true);
  });

  it('reports invalid dimensions, missing tilesets and unsupported edits', () => {
    const { map, base } = makeMap();
    expect(() => readWorld({ ...map, infinite: true }, sources)).toThrow(/finite/);
    expect(() => readWorld(map, {})).toThrow(/terrain.tsj/);
    expect(() => readWorld(makeMap([{ ...tree, rotation: 90 }]).map, sources)).toThrow(/rotation/);
    base.data[1] = 44;
    expect(() => readWorld(map, sources)).toThrow(/GID 44 in Ground/);
    base.data.pop();
    expect(() => readWorld(map, sources)).toThrow(/CSV/);
  });

  it('requires exactly one accessible spawn', () => {
    const { map, base, scene } = makeMap();
    base.data[0] = 2;
    expect(() => readWorld(map, sources)).toThrow(/blocked Spawn/);
    scene.objects = [];
    expect(() => readWorld(map, sources)).toThrow(/Spawn/);
    scene.objects = [spawn, spawn];
    expect(() => readWorld(map, sources)).toThrow(/Duplicate Spawn/);
  });
});
