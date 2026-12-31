import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { surface } from '../src/explore/havenreach';
import { buildWorld } from '../src/explore/landscape';

vi.mock('phaser', () => ({ default: {} }));

function stage() {
  const chain = () => ({
    setDepth: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
    setOrigin: vi.fn().mockReturnThis(),
    setDisplaySize: vi.fn().mockReturnThis(),
    setFlip: vi.fn().mockReturnThis(),
    setAlpha: vi.fn().mockReturnThis(),
    setName: vi.fn().mockReturnThis(),
    getBounds: () => ({ width: 64, contains: () => true }),
    destroy: vi.fn(),
    x: 50,
    depth: 100,
    alpha: 1,
  });
  const tiles = {
    layers: [{ visible: true }, { visible: false }],
    addTilesetImage: () => ({}),
    createLayer: vi.fn(chain),
    destroy: vi.fn(),
  };
  const camera = { renderList: [{}] };
  const draw = vi.fn();
  const image = vi.fn((_x: number, _y: number, _key: string) => chain());
  const addDynamicTexture = vi.fn(() => ({ camera, draw }));
  const scene = {
    make: { tilemap: () => tiles },
    textures: { exists: () => addDynamicTexture.mock.calls.length > 0, addDynamicTexture },
    add: { image },
  } as unknown as Phaser.Scene;
  return { scene, draw, tiles, image, camera, addDynamicTexture };
}

const prop = surface.props[0];
const world = {
  ...surface,
  props: [
    { ...prop, set: 'flowers', depth: -3 },
    { ...prop, set: 'practice', depth: -5 },
    { ...prop, set: 'tree', depth: 100, height: 96 },
    { ...prop, set: 'grass', depth: -10 },
  ],
};

describe('terrain composition', () => {
  it('bakes only visible ground in depth order, releases temporary objects and reuses it on return', () => {
    const { scene, draw, tiles, image, camera } = stage();
    const reveal = buildWorld(scene, world);
    expect(image.mock.calls.map((call) => call[2])).toEqual([
      'grass',
      'flowers',
      'terrain-havenreach',
      'tree',
    ]);
    const [grass, flowers, , tree] = image.mock.results.map((r) => r.value);
    expect(draw).toHaveBeenCalledWith([tiles.createLayer.mock.results[0].value, grass, flowers]);
    expect(tiles.destroy).toHaveBeenCalledOnce();
    expect(grass.destroy).toHaveBeenCalledOnce();
    expect(flowers.destroy).toHaveBeenCalledOnce();
    expect(camera.renderList).toEqual([]);
    reveal(50, 90);
    expect(tree.alpha).toBe(0.46);
    reveal(50, 110);
    expect(tree.alpha).toBe(1);
    image.mockClear();
    buildWorld(scene, world);
    expect(draw).toHaveBeenCalledOnce();
    expect(image.mock.calls.map((call) => call[2])).toEqual(['terrain-havenreach', 'tree']);
  });

  it('keeps live layers and props when the map exceeds the texture budget', () => {
    const { scene, tiles, addDynamicTexture, image } = stage();
    buildWorld(scene, { ...world, map: { ...world.map, width: 1000 } });
    expect(addDynamicTexture).not.toHaveBeenCalled();
    expect(tiles.destroy).not.toHaveBeenCalled();
    expect(image.mock.calls.map((call) => call[2])).toEqual(['flowers', 'tree', 'grass']);
  });
});
