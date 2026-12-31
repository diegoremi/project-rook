import { Loot } from './loot';
import { applyAction, type Action } from './inventory-actions';

const KEY = 'project-rook.explore.loot.v2';
const ENDPOINT = '/api/inventory';
export type Result = 'ok' | 'invalid' | 'conflict' | 'temporary';

function local() {
  try {
    return new Loot(localStorage.getItem(KEY));
  } catch {
    return new Loot();
  }
}

/** Standalone development uses this browser. The private live world never
 * falls back to a separate local save, even when the server is unreachable. */
export class InventoryStore {
  private revision = 0;
  private channel?: BroadcastChannel;
  private localSave?: string;
  constructor(
    public loot = local(),
    readonly hosted = false,
  ) {
    if (!hosted) this.localSave = loot.serialize();
  }

  static async open() {
    try {
      // Discard only the previous test season and its two respawn timers.
      if (!localStorage.getItem(KEY + '.started')) {
        localStorage.removeItem('project-rook.explore.loot.v1');
        for (const i of [0, 1]) localStorage.removeItem('project-rook.respawn.' + i);
        localStorage.setItem(KEY + '.started', '1');
      }
    } catch {
      /* Local storage is optional for a hosted world. */
    }
    if (!document.documentElement.dataset.world) return new InventoryStore();
    const world = new InventoryStore(new Loot(), true);
    await world.refresh();
    return world;
  }

  private async read(response: Response) {
    const { inventory, revision } = await response.json();
    if (!Number.isSafeInteger(revision) || revision < 0 || typeof inventory !== 'string')
      throw Error('Invalid inventory');
    const state = Loot.restore(inventory);
    if (!state) throw Error('Invalid inventory');
    // A focus refresh must not detach a selected stack from its container.
    if (revision <= this.revision) return false;
    this.revision = revision;
    this.loot = state;
    return true;
  }

  /** Send invalidations only. A peer cannot supply or replace a saved inventory. */
  watch(refresh: () => void, signal: AbortSignal) {
    if (signal.aborted) return;
    try {
      const channel = new BroadcastChannel(KEY + (this.hosted ? '.world' : '.local'));
      this.channel = channel;
      channel.onmessage = ({ data }) => {
        if (signal.aborted) return;
        if (this.hosted ? Number.isSafeInteger(data) && data > this.revision : data === 'local')
          refresh();
      };
      signal.addEventListener('abort', () => {
        channel.close();
        if (this.channel === channel) this.channel = undefined;
      });
    } catch {
      // Without BroadcastChannel the hosted game still refreshes on focus.
      if (!this.hosted)
        window.addEventListener(
          'storage',
          (event) => {
            if (event.key === KEY) refresh();
          },
          { signal },
        );
    }
  }

  private announce() {
    try {
      this.channel?.postMessage(this.hosted ? this.revision : 'local');
    } catch {
      // A notification failure must never retry an already committed action.
    }
  }

  private readLocal() {
    try {
      const saved = localStorage.getItem(KEY);
      if (!saved || saved === this.localSave) return false;
      const state = Loot.restore(saved);
      if (!state) return false;
      // Loading a legacy save supplies missing defaults. Compare its canonical
      // version to the pre-action baseline before replacing a completed trade.
      const previous = this.localSave;
      this.localSave = saved;
      const canonical = state.serialize();
      if (canonical === previous || canonical === this.loot.serialize()) return false;
      this.loot = state;
      return true;
    } catch {
      return false;
    }
  }

  async refresh() {
    if (!this.hosted) return this.readLocal();
    const response = await fetch(ENDPOINT, { cache: 'no-store' });
    if (!response.ok) throw Error('Unable to load world');
    return this.read(response);
  }

  commit(action: Action): Result | Promise<Result> {
    if (this.hosted) return this.submit(action);
    const next = action.type === 'drop' && this.loot.nextBody(action.source);
    if (this.readLocal() && (action.type !== 'drop' || this.loot.nextBody(action.source) !== next))
      return 'conflict';
    if (!applyAction(this.loot, action)) return 'invalid';
    return this.writeLocal();
  }

  // A timed action may finish after a different tab committed a newer save.
  // Preserve that save and let the player start again against the new state.
  saveTrade(): Result {
    if (this.hosted) return 'invalid';
    if (this.readLocal()) return 'conflict';
    return this.writeLocal();
  }

  private writeLocal(): Result {
    try {
      const saved = this.loot.serialize();
      localStorage.setItem(KEY, saved);
      this.localSave = saved;
    } catch {
      if (this.localSave) this.loot = new Loot(this.localSave);
      return 'temporary';
    }
    this.announce();
    return 'ok';
  }

  private async submit(action: Action): Promise<Result> {
    const next = action.type === 'drop' && this.loot.nextBody(action.source);
    let body = JSON.stringify({ revision: this.revision, action });
    // A lost response can be retried without repeating a successful action.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          keepalive: true,
        });
        if (response.status === 422) return 'invalid';
        if (!response.ok && response.status !== 409) throw Error('World unavailable');
        await this.read(response);
        if (response.status === 409) {
          // A concurrent item move must not erase a kill. Retry only a definite
          // rejection and only if the next corpse ID for this lair hasn't changed.
          if (!attempt && action.type === 'drop' && this.loot.nextBody(action.source) === next) {
            body = JSON.stringify({ revision: this.revision, action });
            continue;
          }
          return 'conflict';
        }
        this.announce();
        return 'ok';
      } catch (error) {
        if (attempt) throw error;
      }
    }
    throw Error('Unable to save inventory');
  }
}
