import type { DuoClient, ProbeChannel } from './duo-client';
import './performance-monitor.css';

const KEY = 'project-rook.explore.monitor';
const SAMPLE_MS = 1000;
const PROBE_MS = 2000;

export class PerformanceMonitor {
  private guide = document.querySelector<HTMLDialogElement>('#guide')!;
  private panel = document.getElementById('performance')!;
  private toggleButton = document.getElementById('performance-toggle')!;
  private fps = document.getElementById('perf-fps')!;
  private p95 = document.getElementById('perf-p95')!;
  private rtt = document.getElementById('perf-rtt')!;
  private start?: number;
  private previous?: number;
  private intervals: number[] = [];
  private probe?: ProbeChannel;
  private sequence = 0;
  private sentAt?: number;
  private pending?: number;

  constructor(private readonly duo: Pick<DuoClient, 'probe' | 'online'>) {
    try {
      this.panel.hidden = localStorage.getItem(KEY) !== '1';
    } catch {
      this.panel.hidden = true;
    }
    document.getElementById('ping')!.hidden = !duo.online && !duo.probe;
    this.reset();
    document.addEventListener('visibilitychange', this.visibility);
    this.guide.addEventListener('close', this.reset);
  }

  toggle() {
    this.panel.hidden = !this.panel.hidden;
    this.reset();
    try {
      localStorage.setItem(KEY, this.panel.hidden ? '0' : '1');
    } catch {
      // Browser storage is optional.
    }
  }

  private reset = () => {
    this.toggleButton.setAttribute('aria-pressed', String(!this.panel.hidden));
    this.intervals.length = 0;
    this.start = this.previous = undefined;
    this.fps.textContent = this.p95.textContent = '—';
  };

  private visibility = () => {
    this.reset();
    if (document.hidden) this.connect(undefined);
  };

  private connect(channel?: ProbeChannel) {
    if (this.probe) this.probe.onEcho = undefined;
    this.probe = channel;
    // Keep the cadence across quick tab switches. Discard only the old echo.
    this.pending = undefined;
    this.rtt.textContent = '—';
    if (channel)
      channel.onEcho = (id) => {
        if (channel !== this.duo.probe || this.pending !== id || this.sentAt === undefined) return;
        this.pending = undefined;
        const elapsed = performance.now() - this.sentAt;
        this.rtt.textContent = elapsed < PROBE_MS ? String(Math.round(elapsed)) : '—';
      };
  }

  // Use the unclamped display clock. The simulation may run at another rate.
  frame(now: number) {
    if (document.hidden) return;
    if (this.duo.probe !== this.probe) this.connect(this.duo.probe);
    if (this.probe && (this.sentAt === undefined || now - this.sentAt >= PROBE_MS)) {
      const id = ++this.sequence;
      const sent = this.probe.send(id);
      if (this.pending !== undefined || !sent) this.rtt.textContent = '—';
      this.sentAt = now;
      this.pending = sent ? id : undefined;
    }
    if (this.panel.hidden || this.guide.open) return;
    this.start ??= now;
    if (this.previous !== undefined) this.intervals.push(now - this.previous);
    this.previous = now;
    const duration = now - this.start;
    if (duration < SAMPLE_MS) return;
    const count = this.intervals.length;
    const fps = Math.round((1000 * count) / duration);
    this.intervals.sort((a, b) => a - b);
    this.fps.textContent = String(fps);
    this.fps.dataset.rate = fps >= 55 ? 'good' : fps >= 40 ? 'fair' : 'slow';
    this.p95.textContent = String(Math.round(this.intervals[Math.ceil(count * 0.95) - 1]));
    this.start = now;
    this.intervals.length = 0;
  }

  dispose() {
    this.connect(undefined);
    document.removeEventListener('visibilitychange', this.visibility);
    this.guide.removeEventListener('close', this.reset);
  }
}
