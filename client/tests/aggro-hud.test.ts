import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';
import { Hud } from '../src/explore/hud';
import { Motion } from '../src/explore/motion';

describe('Cavern pursuit indicators', () => {
  const motion = new Motion({ x: 23, y: 17 }, () => true);
  const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!;
  const dragon = vi.fn();
  let hud: Hud;

  beforeEach(() => {
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    hud = new Hud(motion, {
      dragon,
      cast: vi.fn(),
      select: vi.fn(),
      cancel: vi.fn(),
      backpack: vi.fn(),
      stairs: vi.fn(),
    });
    hud.setFloor(motion, true);
  });

  afterEach(() => {
    hud.dispose();
    dragon.mockClear();
    document.body.replaceChildren();
    delete document.body.dataset.floor;
  });

  it('updates each pursuer independently without changing the attack action', () => {
    const west = button('west');
    const east = button('east');
    hud.route(0, 0, false, 'self');
    hud.route(1, 0, false, 'ally');
    expect(west.querySelector('span')!.textContent).toBe('Dragón');
    expect(west.querySelector('small')!.textContent).toBe('Tú');
    expect(west.getAttribute('aria-label')).toBe('Atacar al dragón');
    expect(west.getAttribute('aria-description')).toBe('Te persigue.');
    expect(east.getAttribute('aria-label')).toBe('Atacar al dragón magno');
    expect(east.querySelector('small')!.textContent).toBe('Aliado');
    hud.route(0, 0, false, 'ally');
    hud.route(1, 0, false);
    expect(west.querySelector('small')!.textContent).toBe('Aliado');
    expect(west.title).toContain('Persigue a tu aliado.');
    expect(east.textContent).toBe('Magno');
    expect(east.hasAttribute('aria-description')).toBe(false);
    west.querySelector('small')!.click();
    expect(dragon.mock.calls).toEqual([[0]]);
  });

  it('gives loot and respawns priority over even a stale target', () => {
    const west = button('west');
    hud.route(0, 0, false, 'self');
    hud.route(0, 8200, true, 'self');
    expect(west.textContent).toBe('Botín · 9 s');
    expect(west.disabled).toBe(false);
    expect(west.dataset.aggro).toBeUndefined();
    expect(west.hasAttribute('aria-description')).toBe(false);
    hud.route(0, 2500, false, 'ally');
    expect(west.disabled).toBe(true);
    expect(west.textContent).toBe('3 s');
    hud.route(0, 0, false);
    expect(west.textContent).toBe('Dragón');
    expect(west.title).toBe('Atacar al dragón');
  });

  it('clears the last target on leaving the cavern', () => {
    hud.route(1, 0, false, 'self');
    hud.setFloor(motion, false);
    expect(button('east').querySelector('small')).toBeNull();
    expect(button('east').dataset.aggro).toBeUndefined();
  });
});
