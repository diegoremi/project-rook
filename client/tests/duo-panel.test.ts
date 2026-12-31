import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayerView } from '../src/explore/duo';
import { DuoPanel } from '../src/explore/duo-panel';

describe('Local party controls', () => {
  const actions = { support: vi.fn(), follow: vi.fn(), auto: vi.fn() };
  const peer = {
    selected: 0,
    below: true,
    hero: { hp: 127, maxHp: 160, absorb: 12 },
  } as PlayerView;
  let panel: DuoPanel;
  let root: HTMLElement;

  beforeEach(() => {
    document.body.innerHTML = '<header></header>';
    panel = new DuoPanel(actions);
    root = document.getElementById('duo')!;
  });

  afterEach(() => {
    panel.dispose();
    document.body.replaceChildren();
    vi.clearAllMocks();
  });

  it('opens the same game in a second tab only when there is a free seat', () => {
    const link = root.querySelector('a')!;
    expect(root.hidden).toBe(true);
    panel.update(undefined, false, false, false, false, false, 'waiting');
    expect(root.hidden || link.hidden).toBe(false);
    expect(link.href).toBe(location.origin + location.pathname);
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener');
    for (const state of ['full', 'unsupported'] as const) {
      panel.update(undefined, false, false, false, false, false, state);
      expect(link.hidden).toBe(true);
      expect(root.querySelector<HTMLElement>('[role=status]')!.hidden).toBe(false);
    }
    panel.dispose();
    expect(root.isConnected).toBe(false);
  });

  it('can follow between floors, but only a priest on the same floor can select the ally', () => {
    const [ally, follow, auto] = root.querySelectorAll('button');
    panel.update(peer, false, true, false, false, false, 'connected');
    expect(ally.textContent).toContain('Guerrero');
    expect(ally.textContent).toContain('Cavernas');
    expect(ally.textContent).toContain('127 / 160');
    expect(ally.querySelector('.duo-shield b')!.textContent).toBe('12');
    expect(auto.hidden).toBe(true);
    ally.click();
    follow.click();
    expect(actions.follow).toHaveBeenCalledOnce();
    panel.update(peer, true, false, false, true, false, 'connected');
    expect(follow.getAttribute('aria-pressed')).toBe('true');
    ally.click();
    expect(actions.support).not.toHaveBeenCalled();
    expect(auto.hidden).toBe(false);
    auto.click();
    expect(actions.auto).toHaveBeenCalledOnce();
    panel.update(peer, true, true, false, false, true, 'connected');
    expect(auto.getAttribute('aria-pressed')).toBe('true');
    ally.click();
    expect(actions.support).toHaveBeenCalledOnce();
    panel.update(peer, true, true, true, false, false, 'connected');
    expect(ally.getAttribute('aria-pressed')).toBe('true');
    panel.update(undefined, true, true, false, false, false, 'waiting');
    expect(root.querySelector<HTMLElement>('.duo-member')!.hidden).toBe(true);
    expect(root.querySelector('a')!.hidden).toBe(false);
  });
});
