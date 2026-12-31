import { describe, expect, it, afterEach, beforeEach, vi } from 'vitest';
import { Hud } from '../src/explore/hud';
import { Motion } from '../src/explore/motion';
import { Spellbar } from '../src/explore/spellbar';
import { Training } from '../src/explore/training';
import html from '../index.html?raw';

const hero = { x: 0, y: 1 };
const keys = (code: string, repeat = false) =>
  window.dispatchEvent(new KeyboardEvent('keydown', { code, repeat }));

describe('Combat controls', () => {
  let hud: Hud;
  let bar: Spellbar;
  let battle: Training;
  const cast = vi.fn();
  const stairs = vi.fn();
  const backpack = vi.fn();
  const dragon = vi.fn();
  beforeEach(() => {
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    battle = new Training([{ x: 0, y: 0 }]);
    cast.mockClear();
    bar = new Spellbar(battle, cast);
    hud = new Hud(new Motion(hero, () => true), {
      cast,
      select(i) {
        battle.select(i);
        bar.update(0);
      },
      cancel: vi.fn(),
      stairs,
      backpack,
      dragon,
    });
  });
  afterEach(() => {
    hud.dispose();
    document.body.replaceChildren();
  });

  it('switches routes and binds the backpack and stairs to their shortcuts', () => {
    hud.setFloor(new Motion(hero, () => true), true);
    expect(document.querySelector('#position')?.textContent).toContain('Z -1');
    keys('KeyB');
    keys('KeyV');
    keys('KeyV', true);
    expect(stairs).toHaveBeenCalledOnce();
    expect(backpack).toHaveBeenCalledOnce();
    document.querySelector<HTMLButtonElement>('#east')!.click();
    expect(dragon).toHaveBeenCalledWith(1);
    hud.route(1, 29950, true);
    expect(document.querySelector('#east')?.textContent).toBe('Botín · 30 s');
    hud.route(1, 4100, false);
    expect(document.querySelector('#east')?.textContent).toBe('5 s');
    expect(document.querySelector<HTMLButtonElement>('#east')!.disabled).toBe(true);
    hud.route(1, 0, false);
    expect(document.querySelector('#east')?.textContent).toBe('Magno');
    expect(document.querySelector<HTMLButtonElement>('#east')!.disabled).toBe(false);
  });
  it('maps clicks and keys to the displayed abilities and does not cast on key repeat', () => {
    const buttons = () =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('#spells button'));
    expect(buttons()).toHaveLength(3);
    keys('Digit3');
    expect(buttons().map((b) => b.querySelector('.label')!.textContent)).toEqual([
      'Arcano',
      'Fuego',
      'Hielo',
      'Escudo',
    ]);
    keys('Space');
    keys('Space', true);
    buttons()[1].click();
    keys('KeyT');
    keys('KeyY');
    expect(cast.mock.calls).toEqual([[0], [1], [2], [3]]);
    keys('Digit4');
    expect(buttons()).toHaveLength(2);
    expect(buttons()[1].getAttribute('aria-description')).toContain('3 × 3');
  });

  it('shows independent mana, protection and recharge progress and clears expired effects', () => {
    keys('Digit2');
    battle.cast(2, hero, -1);
    bar.update(0);
    const buff = document.querySelector<HTMLElement>('#buff')!;
    const last = () => document.querySelector<HTMLElement>('#spells button:last-child .recharge')!;
    expect(buff.hidden).toBe(false);
    expect(buff.textContent).toContain('32');
    expect(document.querySelector('#mp')?.getAttribute('aria-valuenow')).toBe('100');
    expect(last().hidden).toBe(false);
    keys('Digit1');
    expect(buff.hidden).toBe(true);
    expect(last().hidden).toBe(true);
    keys('Digit2');
    expect(last().hidden).toBe(false);
    battle.update(9000, hero);
    bar.update(9000);
    expect(buff.hidden).toBe(true);
    expect(last().hidden).toBe(true);
  });
});
