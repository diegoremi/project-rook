import type { Skills } from './trades';
import type { Command, Frame } from './duo';
import { DuoClient } from './duo-client';
import { lairs } from './havenreach';
import { remainingRespawn, saveRespawn } from './local-respawns';

// Only the local demo owns a SharedWorker and persists respawns in this browser.
export class LocalDuo extends DuoClient {
  private worker?: SharedWorker;
  private readonly events = new AbortController();
  private drops: Frame['drops'] = [];

  async open() {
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
        worker.port.postMessage({
          type: 'join',
          respawns: lairs.map((_, i) => remainingRespawn(i)),
        });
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

  override localMeals(meals: Skills['meal'][]) {
    this.worker?.port.postMessage({ type: 'meals', meals });
  }

  override send(command: Command) {
    this.worker?.port.postMessage(command);
  }

  protected override receive(data: Frame) {
    if (data.drops.length) {
      this.drops.push(...data.drops);
      this.flushDrops();
    }
    super.receive(data);
  }

  private flushDrops() {
    if (!this.onDrop || !this.drops.length) return;
    for (const { source, tile, remaining } of this.drops.splice(0)) {
      this.onDrop(source, tile);
      saveRespawn(source, remaining);
    }
  }

  override take() {
    this.flushDrops();
    return super.take();
  }

  override close() {
    this.events.abort();
    this.worker?.port.postMessage({ type: 'leave' });
    this.worker?.port.close();
    this.worker = undefined;
  }
}
