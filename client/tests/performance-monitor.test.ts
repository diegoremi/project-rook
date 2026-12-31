import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';
import type { ProbeChannel } from '../src/explore/duo-client';
import { Hud } from '../src/explore/hud';
import { Motion } from '../src/explore/motion';
import { PerformanceMonitor } from '../src/explore/performance-monitor';

describe('Optional performance monitor', () => {
  const byId = (id: string) => document.getElementById(id)!;
  let monitor: PerformanceMonitor;
  let hud: Hud;
  let probe: ProbeChannel;
  beforeEach(() => {
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    probe = { send: vi.fn(() => true) };
    monitor = new PerformanceMonitor({ probe });
    hud = new Hud(new Motion({ x: 0, y: 0 }, () => true), {
      dragon: vi.fn(),
      cast: vi.fn(),
      select: vi.fn(),
      cancel: vi.fn(),
      backpack: vi.fn(),
      stairs: vi.fn(),
      monitor: () => monitor.toggle(),
    });
  });
  afterEach(() => {
    monitor.dispose();
    hud.dispose();
    vi.restoreAllMocks();
    localStorage.clear();
    document.body.replaceChildren();
  });

  it('samples true presentation intervals, including slow frames in the p95', () => {
    monitor.frame(0);
    expect(probe.send).not.toHaveBeenCalled();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F3' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F3', repeat: true }));
    expect(byId('performance-toggle').getAttribute('aria-pressed')).toBe('true');
    for (let i = 0; i <= 60; i++) monitor.frame((i * 1000) / 60);
    expect(byId('perf-fps').textContent).toBe('60');
    expect(byId('perf-p95').textContent).toBe('17');
    for (let i = 1; i <= 45; i++) monitor.frame(1000 + 16 * i);
    for (let i = 1; i <= 5; i++) monitor.frame(1720 + 56 * i);
    expect(byId('perf-fps').textContent).toBe('50');
    expect(byId('perf-p95').textContent).toBe('56');
    expect(probe.send).toHaveBeenCalledTimes(2);
    monitor.dispose();
    monitor = new PerformanceMonitor({});
    expect(byId('performance').hidden).toBe(false);
    byId('performance-toggle').click();
    expect(byId('performance').hidden).toBe(true);
  });

  it('discards stale echoes and hidden intervals without collecting traffic in background', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    monitor.toggle();
    monitor.frame(100);
    vi.spyOn(performance, 'now').mockReturnValue(168);
    probe.onEcho?.(1);
    expect(byId('perf-rtt').textContent).toBe('68');
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    monitor.frame(5000);
    expect(probe.send).toHaveBeenCalledTimes(1);
    expect(probe.onEcho).toBeUndefined();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    monitor.frame(6000);
    expect(byId('perf-fps').textContent).toBe('—');
    expect(probe.send).toHaveBeenLastCalledWith(2);
    probe.onEcho?.(1);
    expect(byId('perf-rtt').textContent).toBe('—');
    monitor.toggle();
    monitor.frame(9000);
    expect(probe.send).toHaveBeenCalledTimes(2);
    expect(probe.onEcho).toBeUndefined();
  });
});
