import { afterEach, describe, expect, it, vi } from 'vitest';
import { WalkingKeys, vectorFor } from '../src/explore/controls';
import { Motion } from '../src/explore/motion';
import { frameFor } from '../src/explore/frames';
import { Hud } from '../src/explore/hud';
import html from '../index.html?raw';

const walker = () => new Motion({ x: 5, y: 5 }, (x, y) => x >= 0 && x < 20 && y >= 0 && y < 20);

describe('Input and avatar', () => {
  afterEach(() => vi.useRealTimers());
  it.each([
    ['KeyQ', 'Numpad7', -1, -1],
    ['KeyW', 'Numpad8', 0, -1],
    ['KeyE', 'Numpad9', 1, -1],
    ['KeyA', 'Numpad4', -1, 0],
    ['KeyD', 'Numpad6', 1, 0],
    ['KeyZ', 'Numpad1', -1, 1],
    ['KeyS', 'Numpad2', 0, 1],
    ['KeyC', 'Numpad3', 1, 1],
  ] as const)('maps %s and %s to the same direction', (letter, pad, dx, dy) => {
    expect(vectorFor(letter)).toEqual([dx, dy]);
    expect(vectorFor(pad)).toEqual([dx, dy]);
    for (let hero = 0; hero < 4; hero++) {
      const frames = [0, 0.25, 0.75].map((progress) => frameFor(hero, { x: dx, y: dy }, progress));
      expect(new Set(frames).size).toBe(3);
      for (const n of frames) expect(Math.floor(n / 15)).toBe(hero);
    }
  });

  it('presses two arrow keys one frame apart for one diagonal with no extra step', () => {
    vi.useFakeTimers();
    const motion = walker();
    const keys = new WalkingKeys(motion);
    keys.press('ArrowLeft');
    vi.advanceTimersByTime(18);
    motion.update(18);
    keys.press('ArrowDown');
    motion.update(50);
    keys.release('ArrowLeft');
    keys.release('ArrowDown');
    motion.update(800);
    expect(motion.tile).toEqual({ x: 4, y: 6 });
  });

  it('handles a short tap and cancels delayed input on focus loss', () => {
    vi.useFakeTimers();
    const motion = walker();
    const keys = new WalkingKeys(motion);
    keys.press('KeyA');
    keys.release('KeyA');
    motion.update(250);
    keys.press('KeyS');
    keys.clear();
    vi.runAllTimers();
    motion.update(1200);
    expect(motion.tile).toEqual({ x: 4, y: 5 });
  });

  it('keeps exactly one selected class and cancels its route on swap', () => {
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    const motion = walker();
    const hud = new Hud(motion);
    const buttons = document.querySelectorAll<HTMLButtonElement>('#heroes button');
    try {
      expect(hud.selected).toBe(0);
      expect(buttons).toHaveLength(4);
      motion.goTo(9, 5);
      motion.update(50);
      for (const i of [1, 2, 3, 0]) {
        if (i % 2 === 1) buttons[i].click();
        else window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit' + (i + 1) }));
        expect(hud.selected).toBe(i);
        expect(document.querySelectorAll('#heroes [aria-pressed=true]')).toHaveLength(1);
        expect(buttons[i].getAttribute('aria-pressed')).toBe('true');
        motion.update(2000);
        expect(motion.tile).toEqual({ x: 6, y: 5 });
      }
    } finally {
      hud.dispose();
      document.body.replaceChildren();
    }
  });
});
