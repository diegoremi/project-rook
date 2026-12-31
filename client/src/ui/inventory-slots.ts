import { resolveDrop, type DragTarget } from '../inventory/drag-drop';
import type { ConnectionManager } from '../networking/connection-manager';
import type { InventorySnapshot, ItemStackInfo } from '../networking/contracts';

const SLOT_TYPE = 'application/x-rook-slot';

type BankConnection = Pick<
  ConnectionManager,
  'depositItemToBankAsync' | 'withdrawItemFromBankAsync'
>;

/** Index one snapshot for a single pass over the occupied and empty slots. */
export function backpackSlots(
  inventory: Pick<InventorySnapshot, 'backpackCapacity' | 'backpackItems'>,
): Array<ItemStackInfo | undefined> {
  const slots = new Array<ItemStackInfo | undefined>(inventory.backpackCapacity);
  for (const item of inventory.backpackItems) {
    if (item.slotIndex >= 0 && item.slotIndex < slots.length) slots[item.slotIndex] ??= item;
  }
  return slots;
}

export function bindBankTransfer(
  slot: HTMLElement,
  target: DragTarget,
  connection: BankConnection,
  label?: string,
): void {
  slot.draggable = true;
  slot.addEventListener('dragstart', (event) => {
    event.dataTransfer?.setData(SLOT_TYPE, `${target.kind}:${target.slotIndex}`);
    if (label) event.dataTransfer?.setData('text/plain', label);
  });
  slot.addEventListener('dragover', (event) => {
    event.preventDefault();
    slot.classList.add('bank-slot--drag-over');
  });
  slot.addEventListener('dragleave', () => {
    slot.classList.remove('bank-slot--drag-over');
  });
  slot.addEventListener('drop', (event) => {
    event.preventDefault();
    slot.classList.remove('bank-slot--drag-over');
    const data = event.dataTransfer?.getData(SLOT_TYPE) ?? '';
    const [kind, index, extra] = data.split(':');
    if ((kind !== 'bank' && kind !== 'backpack') || extra !== undefined || !/^\d+$/.test(index))
      return;
    const slotIndex = Number(index);
    if (!Number.isSafeInteger(slotIndex)) return;

    const action = resolveDrop({ kind, slotIndex }, target);
    if (action?.type === 'depositBank') {
      void connection.depositItemToBankAsync(action.backpackSlotIndex, action.quantity);
    } else if (action?.type === 'withdrawBank') {
      void connection.withdrawItemFromBankAsync(action.bankSlotIndex, action.quantity);
    }
  });
}
