import type { Command, Frame } from './duo';

/** One tab is a controller and renderer. Keep transitions and hits, not stale frames. */
export class DuoClient {
  online?: { invitation?: string };
  private worker?: SharedWorker;
  private pending?: Frame;
  private events = new AbortController();
  state: 'waiting' | 'connected' | 'unsupported' | 'full' | 'solo' = 'solo';
  onDrop?: (source: number, tile: Frame['me']['tile']) => void;
  private drops: Frame['drops'] = [];
  get active() {
    return this.state === 'connected' || this.state === 'waiting';
  }

  async open(respawns: number[]) {
    try {
      const worker = new SharedWorker(new URL('./duo.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker = worker;
      await new Promise<void>((resolve) => {
        let ready = false;
        const finish = () => {
          window.clearTimeout(timeout);
          ready = true;
          resolve();
        };
        const fallback = () => {
          if (ready) return;
          this.state = 'unsupported';
          this.close();
          finish();
        };
        const timeout = window.setTimeout(fallback, 5000);
        worker.onerror = fallback;
        worker.port.onmessage = ({ data }: MessageEvent<Frame | 'full' | 'ping' | 'expired'>) => {
          if (data === 'expired') {
            // A browser can freeze an unused tab for long enough to release its seat.
            if (document.hidden)
              document.addEventListener('visibilitychange', () => location.reload(), {
                once: true,
              });
            else location.reload();
            return;
          }
          if (data === 'ping') {
            worker.port.postMessage({ type: 'pong' });
            return;
          }
          if (data === 'full') {
            this.state = 'full';
            this.close();
            finish();
            return;
          }
          this.state = data.peer ? 'connected' : 'waiting';
          this.receive(data);
          if (!ready) finish();
        };
        worker.port.postMessage({ type: 'join', respawns });
        const { signal } = this.events;
        window.addEventListener('pagehide', () => this.close(), { signal });
        window.addEventListener('pageshow', (e) => {
          if (e.persisted) location.reload();
        });
      });
    } catch {
      this.state = 'unsupported';
      this.close();
    }
    return this;
  }

  send(command: Command) {
    this.worker?.port.postMessage(command);
  }
  protected receive(data: Frame) {
    this.drops.push(...data.drops);
    this.flushDrops();
    const before = this.pending;
    if (before && before.me.below === data.me.below && !document.hidden) {
      data.events = [...before.events, ...data.events].slice(-32);
      if (before.peer?.id === data.peer?.id && before.peer?.below === data.peer?.below)
        data.other = [...before.other, ...data.other].slice(-32);
      data.dragons = [...before.dragons, ...data.dragons].slice(-32);
      data.notice ??= before.notice;
    }
    this.pending = data;
  }
  private flushDrops() {
    if (!this.onDrop) return;
    for (const { source, tile, remaining } of this.drops.splice(0)) {
      this.onDrop(source, tile);
      try {
        localStorage.setItem('project-rook.respawn.' + source, String(Date.now() + remaining));
      } catch {
        /* Optional between sessions. */
      }
    }
  }
  take() {
    this.flushDrops();
    const frame = this.pending;
    this.pending = undefined;
    return frame;
  }
  close() {
    this.events.abort();
    this.worker?.port.postMessage({ type: 'leave' });
    this.worker?.port.close();
    this.worker = undefined;
  }
}
