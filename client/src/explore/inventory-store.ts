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
  constructor(
    public loot = local(),
    readonly hosted = false,
  ) {}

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

  async refresh() {
    if (!this.hosted) return false;
    const response = await fetch(ENDPOINT, { cache: 'no-store' });
    if (!response.ok) throw Error('Unable to load world');
    return this.read(response);
  }

  commit(action: Action): Result | Promise<Result> {
    if (this.hosted) return this.submit(action);
    if (!applyAction(this.loot, action)) return 'invalid';
    try {
      localStorage.setItem(KEY, this.loot.serialize());
    } catch {
      return 'temporary';
    }
    return 'ok';
  }

  private async submit(action: Action): Promise<Result> {
    const body = JSON.stringify({ revision: this.revision, action });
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
        return response.status === 409 ? 'conflict' : 'ok';
      } catch (error) {
        if (attempt) throw error;
      }
    }
    throw Error('Unable to save inventory');
  }
}
