import { applyAction } from './inventory-actions';
import { Loot } from './loot';

interface Statement {
  bind(...values: (number | string)[]): Statement;
  first<T>(): Promise<T | null>;
}
interface WorldDatabase {
  prepare(sql: string): Statement;
}
type Snapshot = { revision: number; inventory: string };

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function read(db: WorldDatabase) {
  const row = await db
    .prepare('SELECT revision, inventory FROM world_inventory WHERE id = 1')
    .first<Snapshot>();
  const loot = row ? Loot.restore(row.inventory) : new Loot();
  // A broken save must never give the world a second first kill.
  if (!loot || (row && (!Number.isSafeInteger(row.revision) || row.revision < 1))) {
    throw new Error('Invalid world inventory');
  }
  return { loot, snapshot: row ?? { revision: 0, inventory: loot.serialize() } };
}

/** One owner-private world. Only accept actions, never a replacement client save. */
export async function worldInventory(request: Request, db: WorldDatabase): Promise<Response> {
  let change: { revision: number; action: unknown } | undefined;
  if (request.method === 'POST') {
    // The hosting proxy may rewrite the worker URL. Prefer the browser's fetch metadata.
    const site = request.headers.get('Sec-Fetch-Site');
    if (
      site ? site !== 'same-origin' : request.headers.get('Origin') !== new URL(request.url).origin
    )
      return reply({ error: 'origin' }, 403);
    if (
      request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
    )
      return reply({ error: 'content-type' }, 415);
    const body = await request.json().catch(() => null);
    if (!Number.isSafeInteger(body?.revision) || body.revision < 0 || !body.action)
      return reply({ error: 'request' }, 400);
    change = body;
  } else if (request.method !== 'GET') {
    return reply({ error: 'method' }, 405);
  }

  try {
    const { snapshot, loot } = await read(db);
    if (!change) return reply(snapshot);
    if (snapshot.revision !== change.revision) return reply(snapshot, 409);
    if (!applyAction(loot, change.action)) return reply({ error: 'action' }, 422);

    // Serialize the initial insert and every later write in one statement. Two
    // tabs may both roll the same unique drop, but only the winner can publish it.
    const saved = await db
      .prepare(
        `INSERT INTO world_inventory (id, revision, inventory) VALUES (1, ?, ?)
        ON CONFLICT(id) DO UPDATE SET revision = excluded.revision, inventory = excluded.inventory
        WHERE world_inventory.revision = excluded.revision - 1
        RETURNING revision, inventory`,
      )
      .bind(snapshot.revision + 1, loot.serialize())
      .first<Snapshot>();
    return saved ? reply(saved) : reply((await read(db)).snapshot, 409);
  } catch {
    return reply({ error: 'inventory-unavailable' }, 503);
  }
}
