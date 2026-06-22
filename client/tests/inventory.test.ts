import { describe, it, expect } from 'vitest';
import { Inventory } from '../src/game/inventory/Inventory';

describe('Inventory', () => {
  it('starts empty', () => {
    const inv = new Inventory(4);
    expect(inv.getEntries()).toEqual([]);
    expect(inv.getCapacity()).toBe(4);
  });

  it('adds a new entry when none exists', () => {
    const inv = new Inventory(4);
    const result = inv.add('gold-coin', 'Gold Coin', 3, 100);
    expect(result).toEqual({ added: 3, remaining: 0 });
    expect(inv.getEntries()).toHaveLength(1);
    expect(inv.getEntries()[0]?.quantity).toBe(3);
  });

  it('merges new pickups into the existing stack up to maxStack', () => {
    const inv = new Inventory(4);
    inv.add('gold-coin', 'Gold Coin', 60, 100);
    const result = inv.add('gold-coin', 'Gold Coin', 80, 100);
    expect(result.added).toBe(80);
    expect(result.remaining).toBe(0);
    expect(inv.getEntries()[0]?.quantity).toBe(100);
    expect(inv.getEntries()[1]?.quantity).toBe(40);
  });

  it('creates a second stack when the first one is full', () => {
    const inv = new Inventory(4);
    inv.add('gold-coin', 'Gold Coin', 100, 100);
    const result = inv.add('gold-coin', 'Gold Coin', 50, 100);
    expect(result).toEqual({ added: 50, remaining: 0 });
    expect(inv.getEntries()).toHaveLength(2);
  });

  it('drops overflow when the inventory is full', () => {
    const inv = new Inventory(1);
    inv.add('potion', 'Potion', 1, 10);
    const result = inv.add('gold-coin', 'Gold Coin', 5, 100);
    expect(result).toEqual({ added: 0, remaining: 5 });
    expect(inv.getEntries()).toHaveLength(1);
    expect(inv.getEntries()[0]?.itemId).toBe('potion');
  });

  it('removes stacks and frees the slot when quantity reaches zero', () => {
    const inv = new Inventory(2);
    inv.add('gold-coin', 'Gold Coin', 5, 100);
    const removed = inv.remove('gold-coin', 5);
    expect(removed).toBe(true);
    expect(inv.getEntries()).toHaveLength(0);
  });

  it('refuses to remove more than the stack contains', () => {
    const inv = new Inventory(2);
    inv.add('gold-coin', 'Gold Coin', 2, 100);
    expect(inv.remove('gold-coin', 5)).toBe(false);
    expect(inv.getEntries()[0]?.quantity).toBe(2);
  });

  it('rejects non-positive quantities', () => {
    const inv = new Inventory(2);
    expect(inv.add('gold-coin', 'Gold Coin', 0, 100)).toEqual({ added: 0, remaining: 0 });
    expect(inv.add('gold-coin', 'Gold Coin', -3, 100)).toEqual({ added: 0, remaining: 0 });
  });

  it('notifies subscribers on add and remove', () => {
    const inv = new Inventory(2);
    const events: number[] = [];
    inv.subscribe((entries) => events.push(entries.length));
    inv.add('gold-coin', 'Gold Coin', 1, 100);
    inv.remove('gold-coin', 1);
    expect(events).toEqual([1, 0]);
  });

  it('unsubscribe stops the listener from receiving further events', () => {
    const inv = new Inventory(2);
    const events: number[] = [];
    const off = inv.subscribe((entries) => events.push(entries.length));
    inv.add('gold-coin', 'Gold Coin', 1, 100);
    off();
    inv.add('gold-coin', 'Gold Coin', 1, 100);
    expect(events).toEqual([1]);
  });

  it('throws when constructed with a non-positive capacity', () => {
    expect(() => new Inventory(0)).toThrow();
    expect(() => new Inventory(-1)).toThrow();
  });
});
