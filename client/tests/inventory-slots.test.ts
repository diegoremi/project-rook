import { describe, expect, it, vi } from 'vitest';
import { backpackSlots, bindBankTransfer } from '../src/ui/inventory-slots';

it('orders sparse backpacks by slot without changing the inventory snapshot', () => {
  const item = {
    itemName: 'Coin',
    itemId: 'copper-coin',
    quantity: 10,
    category: 'Coin',
    equipmentSlot: null,
    slotIndex: 2,
  };
  const items = [item, { ...item, slotIndex: 0 }, { ...item, slotIndex: 6 }];
  const slots = backpackSlots({ backpackCapacity: 4, backpackItems: items });
  expect([...slots]).toStrictEqual([items[1], undefined, item, undefined]);
  expect(items[0]).toBe(item);
});

describe('bank transfer gestures', () => {
  function setup() {
    const connection = {
      depositItemToBankAsync: vi.fn().mockResolvedValue(undefined),
      withdrawItemFromBankAsync: vi.fn().mockResolvedValue(undefined),
    };
    const vault = document.createElement('div');
    const bag = document.createElement('div');
    bindBankTransfer(vault, { kind: 'bank', slotIndex: 4 }, connection);
    bindBankTransfer(bag, { kind: 'backpack', slotIndex: 7 }, connection, 'Coin (10)');

    const data = new Map<string, string>();
    const dataTransfer = {
      getData: (format: string) => data.get(format),
      setData: (format: string, value: string) => data.set(format, value),
    };
    const send = (slot: HTMLElement, type: string) =>
      slot.dispatchEvent(Object.assign(new Event(type), { dataTransfer }));

    return { connection, vault, bag, data, send };
  }

  it('uses the source slot and requests one item in either direction', () => {
    const { connection, vault, bag, data, send } = setup();
    send(bag, 'dragstart');
    expect(data.get('application/x-rook-slot')).toBe('backpack:7');
    expect(data.get('text/plain')).toBe('Coin (10)');
    send(vault, 'dragover');
    expect(vault.classList.contains('bank-slot--drag-over')).toBe(true);
    send(vault, 'drop');
    expect(vault.classList.contains('bank-slot--drag-over')).toBe(false);
    send(vault, 'dragstart');
    send(bag, 'drop');
    expect(connection.depositItemToBankAsync.mock.calls).toEqual([[7, 1]]);
    expect(connection.withdrawItemFromBankAsync.mock.calls).toEqual([[4, 1]]);
  });

  it('ignores same-container drops and malformed slot ids', () => {
    const { connection, vault, bag, data, send } = setup();
    send(bag, 'dragstart');
    send(bag, 'drop');
    send(vault, 'dragstart');
    send(vault, 'drop');
    for (const value of ['other:1', 'bank:-1', 'bank:2:3', 'bank:', 'bank:1x', 'backpack:1.5']) {
      data.set('application/x-rook-slot', value);
      send(vault, 'drop');
      send(bag, 'drop');
    }
    expect(connection.depositItemToBankAsync).not.toHaveBeenCalled();
    expect(connection.withdrawItemFromBankAsync).not.toHaveBeenCalled();
  });
});
