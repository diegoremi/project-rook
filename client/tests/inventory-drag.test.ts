import { describe, it, expect } from 'vitest';
import { resolveDrop, canDropOnTarget } from '../src/inventory/drag-drop';

describe('resolveDrop', () => {
  it('moves backpack to empty backpack slot', () => {
    const action = resolveDrop(
      { kind: 'backpack', slotIndex: 0, itemId: 'beetle-shell', quantity: 1 },
      { kind: 'backpack', slotIndex: 5 },
    );
    expect(action).toEqual({ type: 'moveBackpack', fromSlot: 0, toSlot: 5 });
  });

  it('rejects backpack to same slot', () => {
    const action = resolveDrop(
      { kind: 'backpack', slotIndex: 0, itemId: 'beetle-shell', quantity: 1 },
      { kind: 'backpack', slotIndex: 0 },
    );
    expect(action).toBeNull();
  });

  it('picks up ground item to backpack', () => {
    const action = resolveDrop(
      { kind: 'ground', groundItemId: 'g1', itemId: 'copper-coin', quantity: 3 },
      { kind: 'backpack', slotIndex: 2 },
    );
    expect(action).toEqual({ type: 'pickupGround', groundItemId: 'g1' });
  });

  it('deposits backpack stack to bank', () => {
    const action = resolveDrop(
      { kind: 'backpack', slotIndex: 1, itemId: 'copper-coin', quantity: 50 },
      { kind: 'bank', slotIndex: 0 },
    );
    expect(action).toEqual({ type: 'depositBank', backpackSlotIndex: 1, quantity: 1 });
  });

  it('withdraws bank stack to backpack', () => {
    const action = resolveDrop(
      { kind: 'bank', slotIndex: 0, itemId: 'copper-coin', quantity: 50 },
      { kind: 'backpack', slotIndex: 4 },
    );
    expect(action).toEqual({ type: 'withdrawBank', bankSlotIndex: 0, quantity: 1 });
  });

  it('rejects ground item to bank', () => {
    const action = resolveDrop(
      { kind: 'ground', groundItemId: 'g1', itemId: 'copper-coin', quantity: 3 },
      { kind: 'bank', slotIndex: 0 },
    );
    expect(action).toBeNull();
  });

  it('rejects bank to bank', () => {
    const action = resolveDrop(
      { kind: 'bank', slotIndex: 0, itemId: 'copper-coin', quantity: 1 },
      { kind: 'bank', slotIndex: 1 },
    );
    expect(action).toBeNull();
  });

  it('canDropOnTarget returns true for valid drops', () => {
    expect(canDropOnTarget(
      { kind: 'backpack', slotIndex: 0, itemId: 'x', quantity: 1 },
      { kind: 'backpack', slotIndex: 3 },
    )).toBe(true);
  });

  it('canDropOnTarget returns false for invalid drops', () => {
    expect(canDropOnTarget(
      { kind: 'bank', slotIndex: 0, itemId: 'x', quantity: 1 },
      { kind: 'bank', slotIndex: 3 },
    )).toBe(false);
  });
});
