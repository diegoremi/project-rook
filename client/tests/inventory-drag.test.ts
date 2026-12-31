import { describe, it, expect } from 'vitest';
import { resolveDrop } from '../src/inventory/drag-drop';

describe('resolveDrop', () => {
  it('moves backpack to empty backpack slot', () => {
    const action = resolveDrop(
      { kind: 'backpack', slotIndex: 0 },
      { kind: 'backpack', slotIndex: 5 },
    );
    expect(action).toEqual({ type: 'moveBackpack', fromSlot: 0, toSlot: 5 });
  });

  it('rejects backpack to same slot', () => {
    const action = resolveDrop(
      { kind: 'backpack', slotIndex: 0 },
      { kind: 'backpack', slotIndex: 0 },
    );
    expect(action).toBeNull();
  });

  it('picks up ground item to backpack', () => {
    const action = resolveDrop(
      { kind: 'ground', groundItemId: 'g1' },
      { kind: 'backpack', slotIndex: 2 },
    );
    expect(action).toEqual({ type: 'pickupGround', groundItemId: 'g1' });
  });

  it('deposits backpack stack to bank', () => {
    const action = resolveDrop({ kind: 'backpack', slotIndex: 1 }, { kind: 'bank', slotIndex: 0 });
    expect(action).toEqual({ type: 'depositBank', backpackSlotIndex: 1, quantity: 1 });
  });

  it('withdraws bank stack to backpack', () => {
    const action = resolveDrop({ kind: 'bank', slotIndex: 0 }, { kind: 'backpack', slotIndex: 4 });
    expect(action).toEqual({ type: 'withdrawBank', bankSlotIndex: 0, quantity: 1 });
  });

  it('rejects ground item to bank', () => {
    const action = resolveDrop(
      { kind: 'ground', groundItemId: 'g1' },
      { kind: 'bank', slotIndex: 0 },
    );
    expect(action).toBeNull();
  });

  it('rejects bank to bank', () => {
    const action = resolveDrop({ kind: 'bank', slotIndex: 0 }, { kind: 'bank', slotIndex: 1 });
    expect(action).toBeNull();
  });
});
