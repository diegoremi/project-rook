import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';
import { Expedition } from '../src/explore/expedition';
import { Hud } from '../src/explore/hud';
import { Spellbar } from '../src/explore/spellbar';

const key = (code: string, repeat = false) =>
  window.dispatchEvent(new KeyboardEvent('keydown', { code, repeat }));
const node = (id: string) => document.getElementById(id)!;
const spell = (slot: number) =>
  document.querySelectorAll<HTMLButtonElement>('#spells button')[slot];

describe('Priest support controls', () => {
  let trip: Expedition;
  let hud: Hud;
  let bar: Spellbar;

  function refresh() {
    const { encounter } = trip.active;
    bar.update(0, encounter.target, encounter.supportTarget);
  }

  function cast(slot: number) {
    bar.notify(trip.active.encounter.request(slot));
    refresh();
  }

  function mount() {
    hud.setFloor(trip.active.motion, trip.below);
    bar = new Spellbar(trip.active.encounter.battle, cast);
  }

  beforeEach(() => {
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    trip = new Expedition();
    hud = new Hud(trip.active.motion, {
      cast,
      select(index) {
        trip.active.encounter.select(index);
        refresh();
      },
      support(choice) {
        const { encounter } = trip.active;
        const self = choice === 'self' || (choice === 'toggle' && encounter.supportTarget >= 0);
        encounter.focusSupport(self ? -1 : encounter.battle.partner);
        refresh();
      },
      cancel: () => trip.cancel(),
      stairs: vi.fn(),
      backpack: vi.fn(),
      dragon: vi.fn(),
    });
    mount();
  });

  afterEach(() => {
    hud.dispose();
    document.body.replaceChildren();
    delete document.body.dataset.floor;
  });

  function expectSelection(partner: boolean) {
    expect(node('support').hidden).toBe(false);
    expect(node('support-self').getAttribute('aria-pressed')).toBe(String(!partner));
    expect(node('support-partner').getAttribute('aria-pressed')).toBe(String(partner));
    expect(trip.active.encounter.supportTarget).toBe(partner ? 0 : -1);
    for (const slot of [1, 2]) {
      const tip = spell(slot).getAttribute('aria-description');
      expect(tip).toContain(partner ? 'Para el muñeco' : 'Para ti');
      expect(tip).toContain(partner ? '5 casillas' : 'Personal');
    }
    expect(spell(0).getAttribute('aria-description')).not.toContain('Para ');
  }

  it('starts on self, accepts explicit choices and toggles only once per X press', () => {
    expect(node('support').hidden).toBe(true);
    key('Digit2');
    expectSelection(false);
    node('support-partner').click();
    expectSelection(true);
    node('support-self').click();
    expectSelection(false);
    key('KeyX');
    key('KeyX', true);
    expectSelection(true);
    key('KeyX');
    expectSelection(false);
  });

  it('shows the dummy’s healing and barrier separately from the priest’s health and buffs', () => {
    key('Digit2');
    const { encounter, motion } = trip.active;
    const { hero, targets } = encounter.battle;
    const dummy = targets[0];
    motion.reset({ x: dummy.tile.x, y: dummy.tile.y + 1 });
    dummy.hp = 100;
    hero.hp = 50;
    node('support-partner').click();
    expect(node('support-health').textContent).toBe('100 / 220');
    key('KeyR');
    expect(node('support-health').textContent).toBe('160 / 220');
    expect(node('hp').getAttribute('aria-valuenow')).toBe('50');
    spell(2).click();
    expect(node('mp').getAttribute('aria-valuenow')).toBe('84');
    expect(node('buff').hidden).toBe(false);
    expect(node('buff').textContent).toContain('Muñeco · Barrera 32');
    expect(spell(2).classList.contains('buffed')).toBe(true);
    node('support-self').click();
    expect(spell(2).classList.contains('buffed')).toBe(false);
    expect(node('buff').textContent).toContain('Muñeco · Barrera 32');
    encounter.update(7100);
    refresh();
    expect(node('buff').hidden).toBe(true);
  });

  it('clears the recipient when switching classes and when leaving the practice floor', () => {
    key('Digit2');
    key('KeyX');
    expectSelection(true);
    key('Digit3');
    expect(node('support').hidden).toBe(true);
    expect(trip.active.encounter.supportTarget).toBe(-1);
    key('Digit2');
    expectSelection(false);
    key('KeyX');
    expectSelection(true);
    trip.changeFloor();
    mount();
    expect(node('support').hidden).toBe(true);
    expect(trip.active.encounter.supportTarget).toBe(-1);
    trip.changeFloor();
    mount();
    expectSelection(false);
  });
});
