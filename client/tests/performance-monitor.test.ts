import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import html from '../index.html?raw';
import type { ProbeChannel } from '../src/explore/duo-client';
import { Hud } from '../src/explore/hud';
import { Motion } from '../src/explore/motion';
import { PerformanceMonitor } from '../src/explore/performance-monitor';

describe('Room ping and optional frame monitor', () => {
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
    expect(probe.send).toHaveBeenCalledOnce();
    expect(byId('performance').hidden).toBe(true);
    expect(byId('ping').hidden).toBe(false);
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
    expect(byId('ping').hidden).toBe(true);
    expect(byId('performance').hidden).toBe(false);
    byId('performance-toggle').click();
    expect(byId('performance').hidden).toBe(true);
  });

  it('shows room ping in ms independently of F3, and clears lost or failed probes', () => {
    monitor.frame(100);
    vi.spyOn(performance, 'now').mockReturnValue(216);
    probe.onEcho?.(1);
    expect(byId('ping').textContent).toBe('Ping 116 ms');
    monitor.toggle();
    monitor.toggle();
    monitor.frame(2000);
    expect(probe.send).toHaveBeenCalledOnce();
    expect(byId('perf-rtt').textContent).toBe('116');
    monitor.frame(2100);
    monitor.frame(4100);
    expect(byId('perf-rtt').textContent).toBe('—');
    vi.spyOn(performance, 'now').mockReturnValue(4116);
    probe.onEcho?.(3);
    expect(byId('perf-rtt').textContent).toBe('16');
    vi.mocked(probe.send).mockReturnValue(false);
    monitor.frame(6100);
    expect(byId('perf-rtt').textContent).toBe('—');
  });

  it('negotiates pings only on supported connections and rejects pre-reconnect echoes', () => {
    monitor.dispose();
    const room: { online: object; probe?: ProbeChannel } = { online: {} };
    monitor = new PerformanceMonitor(room);
    monitor.frame(0);
    expect(byId('ping').hidden).toBe(false);
    expect(byId('perf-rtt').textContent).toBe('—');
    room.probe = probe;
    monitor.frame(500);
    const stale = probe.onEcho;
    room.probe = undefined;
    monitor.frame(600);
    expect(probe.onEcho).toBeUndefined();
    expect(byId('perf-rtt').textContent).toBe('—');
    room.probe = { send: vi.fn(() => true) };
    monitor.frame(2500);
    vi.spyOn(performance, 'now').mockReturnValue(2600);
    stale?.(1);
    expect(byId('perf-rtt').textContent).toBe('—');
    room.probe.onEcho?.(2);
    expect(byId('perf-rtt').textContent).toBe('100');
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
    expect(probe.send).toHaveBeenCalledTimes(3);
    expect(probe.onEcho).toBeDefined();
  });
});
