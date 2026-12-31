import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Loot, stack } from '../src/explore/loot';
import { TradePanel } from '../src/explore/trade-panel';
import { sites } from '../src/explore/trades';

const site = (id: string) => sites.find((s) => s.id === id)!;
const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!;
const content = () => document.querySelector('#trade-body')!.textContent;
const key = (code: string) =>
  document.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code }),
  );

describe('Profession actions', () => {
  let panel: TradePanel, loot: Loot, dialog: HTMLDialogElement;
  let at: string;
  const send = vi.fn(),
    visit = vi.fn(),
    stop = vi.fn(),
    notify = vi.fn();
  beforeEach(() => {
    loot = new Loot();
    at = 'village';
    panel = new TradePanel({
      send,
      visit,
      stop,
      notify,
      loot: () => loot,
      hero: () => 1,
      tile: () => site(at).stand,
      reduced: true,
    });
    dialog = document.querySelector('#trade-panel')!;
    dialog.showModal = () => {
      dialog.open = true;
    };
    dialog.close = () => {
      dialog.open = false;
    };
  });
  afterEach(() => {
    panel.dispose();
    document.body.replaceChildren();
    vi.clearAllMocks();
  });

  it('walks to a site before offering the action, respecting the selected hero, floor and rank', () => {
    panel.open(false);
    expect(stop).toHaveBeenCalledOnce();
    expect(dialog.textContent).toContain('Sacerdote');
    expect(button('[data-visit=iron]')).toBeNull();
    loot.skills[1].xp.mining = 5;
    panel.refresh();
    expect(content()).toContain('Oficial');
    button('[data-visit=iron]').click();
    expect(visit).toHaveBeenCalledWith(site('iron'));
    expect(send).not.toHaveBeenCalled();
    expect(panel.visible).toBe(false);
    at = 'iron';
    panel.open(true, site('iron'));
    button('[data-start=iron]').click();
    button('[data-start=iron]').click();
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith({ type: 'start', site: 'iron' });
    expect(loot.skills[1].xp.mining).toBe(5);
  });

  it('reflects occupied, emptied and refilled veins using the room clock', () => {
    panel.sync({ busy: ['village'], now: 500 });
    panel.open(false);
    expect(content()).toContain('En uso');
    loot.veins.village = { charges: 0, until: 91500 };
    panel.sync({ busy: [], now: 1500 });
    expect(button('[data-start=village]')).toBeNull();
    expect(content()).toContain('1:30');
    panel.sync({ busy: [], now: 91500 });
    expect(button('[data-start=village]').disabled).toBe(false);
  });

  it('lets a player reel in from the HUD or by tapping the float, only after a bite', () => {
    at = 'dock';
    panel.open(false, site(at));
    button('[data-start=dock]').click();
    const wait = { site: at, phase: 'waiting' as const, until: 0 };
    const bite = { site: at, phase: 'bite' as const, until: 5000 };
    panel.sync({ busy: [], now: 0, job: wait });
    expect(panel.visible).toBe(false);
    expect(button('#trade-reel').disabled).toBe(true);
    panel.open(false, site(at));
    expect(send).toHaveBeenCalledOnce();
    panel.sync({ busy: [], now: 3000, job: bite });
    button('#trade-reel').click();
    expect(send).toHaveBeenLastCalledWith({ type: 'reel' });
    panel.sync({ busy: [], now: 3450 }, 'Trucha ×1');
    expect(notify).toHaveBeenCalledWith('Trucha ×1');
    button('#trade-repeat').click();
    expect(send).toHaveBeenLastCalledWith({ type: 'start', site: at });
    panel.sync({ busy: [], now: 3500, job: wait });
    panel.sync({ busy: [], now: 5500, job: { ...bite, until: 7500 } });
    panel.open(false, site(at));
    expect(send).toHaveBeenLastCalledWith({ type: 'reel' });
  });

  it('offers recipes from worn nested inventory only, and keeps the hook upgrade permanent', () => {
    at = 'bench';
    loot.stash[0] = stack('copper', 2);
    panel.open(false, site(at));
    expect(button('[data-craft=hook]').disabled).toBe(true);
    loot.packs[1][2]!.inside![0] = stack('copper', 2);
    panel.refresh();
    button('[data-craft=hook]').click();
    expect(send).toHaveBeenCalledWith({ type: 'craft', recipe: 'hook' });
    loot.skills[1].hook = true;
    panel.sync({ busy: [], now: 30 }, 'Anzuelo de cobre');
    expect(button('[data-craft=hook]')).toBeNull();
    button('[data-profession=fishing]').click();
    expect(content()).toContain('3 s');
  });

  it('lets heroes eat while away from the fire and renders the meal timer and plain notices', () => {
    loot.packs[1][3] = stack('stew', 2);
    panel.open(false);
    button('[data-profession=cooking]').click();
    expect(button('[data-craft=roast]')).toBeNull();
    button('[data-eat=stew]').click();
    expect(send).toHaveBeenCalledWith({ type: 'eat', food: 'stew' });
    loot.skills[1].meal = { id: 'stew', until: 300020 };
    panel.sync({ busy: [], now: 20 }, '<em>Comida</em>');
    expect(dialog.querySelector('.trade-meal')!.textContent).toContain('5:00');
    expect(dialog.querySelector('em')).toBeNull();
    panel.sync({ busy: [], now: 300020 });
    expect(dialog.querySelector('.trade-meal')).toBeNull();
  });

  it('isolates native modal shortcuts and releases keyboard control on close', () => {
    const onKey = vi.fn();
    window.addEventListener('keydown', onKey);
    try {
      panel.open(false);
      for (const code of ['Enter', 'Space', 'KeyW', 'KeyM', 'Tab']) expect(key(code)).toBe(true);
      expect(key('Escape')).toBe(false);
      expect(onKey).not.toHaveBeenCalled();
      expect(panel.visible).toBe(false);
      key('KeyW');
      expect(onKey).toHaveBeenCalledOnce();
    } finally {
      window.removeEventListener('keydown', onKey);
    }
  });
});
