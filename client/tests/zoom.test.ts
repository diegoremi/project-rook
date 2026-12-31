import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';
import { Hud } from '../src/explore/hud';
import { cavern, surface } from '../src/explore/havenreach';
import { Motion } from '../src/explore/motion';
import { cameraZoom, readZoom, saveZoom } from '../src/explore/zoom';

describe('World scale', () => {
  it.each([
    [1366, 768],
    [1920, 1080],
    [390, 844],
    [844, 390],
    [1024, 768],
  ])('fits the map at minimum zoom and keeps steps proportional at %i × %i', (width, height) => {
    const base = cameraZoom(width, height, 100);
    const wide = cameraZoom(width, height, 80);
    for (const { map } of [surface, cavern]) {
      expect(map.tilewidth).toBe(32);
      expect(map.tileheight).toBe(32);
      expect(width / wide).toBeLessThanOrEqual(map.width * map.tilewidth);
      expect(height / wide).toBeLessThanOrEqual(map.height * map.tileheight);
    }
    expect(wide).toBeCloseTo(0.8 * base);
    expect(cameraZoom(width, height, 120)).toBeCloseTo(1.2 * base);
  });

  it('keeps both dragon lairs in view when entering on desktop', () => {
    expect(1366 / cameraZoom(1366, 768, 100)).toBeGreaterThanOrEqual(1088);
  });
});

describe('Personal map zoom', () => {
  let hud: Hud;
  const motion = new Motion(surface.spawn, () => true);
  const button = (id: string) => document.querySelector<HTMLButtonElement>('#zoom-' + id)!;
  const press = (key: string, options?: ConstructorParameters<typeof KeyboardEvent>[1]) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key, ...options }));

  beforeEach(() => {
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    hud = new Hud(motion);
  });
  afterEach(() => {
    hud.dispose();
    vi.restoreAllMocks();
    localStorage.clear();
    document.body.replaceChildren();
  });

  it('retains the same preference through floor changes and a new session', () => {
    expect(hud.zoom).toBe(100);
    press('+');
    hud.setFloor(motion, true);
    expect(hud.zoom).toBe(110);
    expect(button('reset').textContent).toBe('110 %');
    hud.setFloor(motion, false);
    expect(hud.zoom).toBe(110);
    hud.dispose();
    hud = new Hud(motion);
    expect(hud.zoom).toBe(110);
    press('0');
    expect(hud.zoom).toBe(100);
    expect(readZoom()).toBe(100);
  });

  it('honors browser shortcuts, bounds both input methods and resets on tap', () => {
    press('+', { ctrlKey: true });
    press('-', { metaKey: true });
    press('+', { repeat: true });
    expect(hud.zoom).toBe(100);
    button('out').click();
    press('-');
    press('-');
    expect(button('out').disabled).toBe(true);
    expect(hud.zoom).toBe(80);
    button('reset').click();
    expect(hud.zoom).toBe(100);
    button('in').click();
    press('=');
    press('+');
    expect(button('in').disabled).toBe(true);
    expect(hud.zoom).toBe(120);
  });

  it('ignores invalid preferences and still zooms without browser storage', () => {
    for (const invalid of [0, 79, 95, 130, Infinity, NaN]) {
      saveZoom(invalid);
      expect(readZoom()).toBe(100);
    }
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw Error('blocked');
    });
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw Error('blocked');
    });
    expect(readZoom()).toBe(100);
    button('in').click();
    expect(hud.zoom).toBe(110);
  });
});
