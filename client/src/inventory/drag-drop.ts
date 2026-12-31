export type DragTarget = { kind: 'backpack' | 'bank'; slotIndex: number };
type DragSource = DragTarget | { kind: 'ground'; groundItemId: string };

export type DropAction =
  | { type: 'moveBackpack'; fromSlot: number; toSlot: number }
  | { type: 'pickupGround'; groundItemId: string }
  | { type: 'depositBank'; backpackSlotIndex: number; quantity: number }
  | { type: 'withdrawBank'; bankSlotIndex: number; quantity: number };

export function resolveDrop(source: DragSource, target: DragTarget): DropAction | null {
  if (source.kind === 'backpack' && target.kind === 'backpack') {
    if (source.slotIndex === target.slotIndex) return null;
    return { type: 'moveBackpack', fromSlot: source.slotIndex, toSlot: target.slotIndex };
  }
  if (source.kind === 'ground' && target.kind === 'backpack') {
    return { type: 'pickupGround', groundItemId: source.groundItemId };
  }
  if (source.kind === 'backpack' && target.kind === 'bank') {
    return { type: 'depositBank', backpackSlotIndex: source.slotIndex, quantity: 1 };
  }
  if (source.kind === 'bank' && target.kind === 'backpack') {
    return { type: 'withdrawBank', bankSlotIndex: source.slotIndex, quantity: 1 };
  }
  return null;
}
