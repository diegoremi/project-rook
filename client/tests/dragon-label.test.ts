import { describe, expect, it } from 'vitest';
import { placeDragonLabel } from '../src/explore/dragon-label';
import { cameraZoom } from '../src/explore/zoom';

describe('Dragon names and target alerts', () => {
  const view = { width: 844, height: 390, scrollX: 330, scrollY: 295, zoom: 1 };
  const dragon = { x: 336, y: 528, size: 155 };
  const magno = { x: 1200, y: 528, size: 192 };

  it('moves the Magno alert clear of the target indicator on desktop', () => {
    const zoom = cameraZoom(1366, 768, 100);
    const camera = { width: 1366, height: 768, scrollX: 320, scrollY: 160, zoom };
    const paths = { left: 514, right: 852, top: 18, bottom: 77 };
    const anchor = placeDragonLabel(camera, [paths], magno, 200, 35)!;
    const top = 384 + (anchor.y - camera.scrollY - 384 - 35) * zoom;
    expect(top).toBeGreaterThan(paths.bottom + 4);
  });

  it('keeps a clear name centered above its dragon even when the camera has scrolled', () => {
    const camera = { ...view, scrollX: 108, zoom: 0.8 };
    expect(placeDragonLabel(camera, [], dragon, 122, 30)).toEqual({ x: 336, y: 361 });
  });

  it.each([80, 100, 120])('clears the controls and screen edges at %i%%', (percent) => {
    const zoom = cameraZoom(view.width, view.height, percent);
    const camera = { ...view, zoom };
    const hud = [
      { left: 11, right: 171, top: 11, bottom: 60 },
      { left: 291, right: 553, top: 11, bottom: 62 },
      { left: 691, right: 833, top: 11, bottom: 55 },
      { left: 87, right: 757, top: 294, bottom: 379 },
    ];
    for (const panel of [
      { left: 11, right: 143, top: 66, bottom: 114 }, // invitation
      { left: 11, right: 203, top: 66, bottom: 191 }, // teammate
    ]) {
      const controls = [...hud, panel];
      for (const target of [dragon, magno]) {
        const width = target === dragon ? 122 : 162;
        const anchor = placeDragonLabel(camera, controls, target, width, 35)!;
        const x = 422 + (anchor.x - 752) * zoom;
        const y = 195 + (anchor.y - 490) * zoom;
        const left = x - (width / 2) * zoom;
        const right = x + (width / 2) * zoom;
        const top = y - 35 * zoom;
        const bottom = y + 8 * zoom;
        expect(Math.min(left, top, camera.width - right, camera.height - bottom)).toBeGreaterThan(
          4,
        );
        for (const c of controls) {
          expect(
            Math.max(c.left - right, left - c.right, c.top - bottom, top - c.bottom),
          ).toBeGreaterThan(4);
        }
      }
    }
  });

  it('fits beside a tall panel when there is no space below or above it', () => {
    const panel = { left: 0, right: 195, top: 0, bottom: 390 };
    const camera = { ...view, scrollX: 175 };
    const anchor = placeDragonLabel(camera, [panel], dragon, 122, 30)!;
    expect(anchor.x - camera.scrollX - 61).toBeGreaterThan(panel.right);
    expect(anchor.y).toBe(361);
  });

  it('does not reveal dragons outside the camera or cover a full-screen panel', () => {
    expect(placeDragonLabel({ ...view, scrollX: 500 }, [], dragon, 122, 30)).toBeUndefined();
    const cover = { left: 0, top: 0, right: 844, bottom: 390 };
    expect(placeDragonLabel(view, [cover], dragon, 122, 30)).toBeUndefined();
  });
});
