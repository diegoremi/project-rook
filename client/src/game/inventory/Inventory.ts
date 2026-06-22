/**
 * In-memory inventory.
 *
 * The vertical slice keeps the inventory in memory: no persistence, no
 * server. Stacks are represented as `{ itemId, quantity }`. Pickups
 * merge into existing stacks of the same `itemId` up to a per-item
 * `maxStack` ceiling.
 *
 * `Inventory` does not render anything — the scene reads the entries
 * and passes them to `Hud`.
 */

export interface InventoryEntry {
  readonly itemId: string;
  readonly itemName: string;
  quantity: number;
  readonly maxStack: number;
}

export class Inventory {
  private readonly capacity: number;
  private readonly entries: InventoryEntry[] = [];
  private readonly listeners: Array<(entries: ReadonlyArray<InventoryEntry>) => void> = [];

  constructor(capacity: number) {
    if (capacity <= 0) {
      throw new Error('Inventory capacity must be positive');
    }
    this.capacity = capacity;
  }

  public getCapacity(): number {
    return this.capacity;
  }

  public getEntries(): ReadonlyArray<InventoryEntry> {
    return this.entries.slice();
  }

  public findById(itemId: string): InventoryEntry | null {
    return this.entries.find((entry) => entry.itemId === itemId) ?? null;
  }

  public add(itemId: string, itemName: string, quantity: number, maxStack: number): {
    added: number;
    remaining: number;
  } {
    if (quantity <= 0) {
      return { added: 0, remaining: 0 };
    }
    let remaining = quantity;
    const existing = this.findById(itemId);
    if (existing) {
      const room = existing.maxStack - existing.quantity;
      const take = Math.min(room, remaining);
      if (take > 0) {
        existing.quantity += take;
        remaining -= take;
      }
    }
    while (remaining > 0 && this.entries.length < this.capacity) {
      const take = Math.min(maxStack, remaining);
      this.entries.push({ itemId, itemName, quantity: take, maxStack });
      remaining -= take;
    }
    this.emit();
    return { added: quantity - remaining, remaining };
  }

  public remove(itemId: string, quantity: number): boolean {
    const entry = this.findById(itemId);
    if (!entry || entry.quantity < quantity) {
      return false;
    }
    entry.quantity -= quantity;
    if (entry.quantity === 0) {
      const idx = this.entries.indexOf(entry);
      this.entries.splice(idx, 1);
    }
    this.emit();
    return true;
  }

  public clear(): void {
    this.entries.length = 0;
    this.emit();
  }

  public subscribe(listener: (entries: ReadonlyArray<InventoryEntry>) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const idx = this.listeners.indexOf(listener);
      if (idx >= 0) {
        this.listeners.splice(idx, 1);
      }
    };
  }

  private emit(): void {
    const snapshot = this.getEntries();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
