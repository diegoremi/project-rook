import { afterEach, expect, it, vi } from 'vitest';
import { MinimapRenderer } from '../src/rendering/minimap';

afterEach(() => {
  vi.restoreAllMocks();
});

it('paints static terrain once, then restores it and redraws only current markers', () => {
  const canvas = document.createElement('canvas');
  canvas.width = 40;
  canvas.height = 20;
  const base = { fillRect: vi.fn() };
  const overlay = {
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    arc: vi.fn(),
    beginPath: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    base as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(canvas, 'getContext').mockReturnValue(overlay as unknown as CanvasRenderingContext2D);

  const tileAt = vi.fn((x: number, y: number) => x + y);
  const renderer = new MinimapRenderer(canvas, {
    width: 2,
    height: 2,
    tileAt,
    solidTiles: new Set([1]),
  });
  renderer.draw({
    player: { x: 1, y: 1 },
    creatures: [{ tileX: 0, tileY: 1 }],
    npcs: [{ tileX: 1, tileY: 0 }],
    doors: [{ x: 0, y: 0, unlocked: false }],
  });
  expect(overlay.fillRect.mock.calls).toEqual([
    [-1, -1, 22, 12],
    [19, -1, 3, 3],
    [-1, 9, 3, 3],
  ]);
  expect(overlay.arc).toHaveBeenCalledWith(30, 15, 3, 0, Math.PI * 2);

  renderer.draw({ player: null, creatures: [], npcs: [], doors: [] });
  expect(tileAt).toHaveBeenCalledTimes(4);
  expect(base.fillRect).toHaveBeenCalledTimes(5);
  expect(overlay.drawImage).toHaveBeenCalledTimes(2);
  expect(overlay.drawImage.mock.calls[0][0]).toBe(overlay.drawImage.mock.calls[1][0]);
  expect(overlay.fillRect).toHaveBeenCalledTimes(3);
  expect(overlay.arc).toHaveBeenCalledTimes(1);
});
