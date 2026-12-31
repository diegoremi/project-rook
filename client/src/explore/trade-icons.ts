import { gear } from './equipment';
import { goods, type Item } from './loot';
import './trade-icons.css';

// Items keep their stable catalogue numbers. The second 4 × 4 sheet starts at 16.
// The final rows are reserved for permanent tools and profession emblems.
const tradeStart = 16;
export const toolFrames = { pickaxe: 8, rod: 9, hook: 10, pot: 11, kit: 12 } as const;

export function itemSprite(id: Item) {
  const frame = goods[id].frame;
  if (gear(id)) return { atlas: 'gear', frame };
  if (frame >= tradeStart) return { atlas: 'trades', frame: frame - tradeStart };
  return { atlas: 'loot', frame };
}

function sprite({ atlas, frame }: ReturnType<typeof itemSprite>, className: string) {
  const side = atlas === 'gear' ? 6 : 4;
  const column = ((frame % side) * 100) / (side - 1);
  const row = (Math.floor(frame / side) * 100) / (side - 1);
  return `<i aria-hidden="true" class="${className} ${atlas}-art" style="background-position:${column}% ${row}%"></i>`;
}

export function icon(id: Item) {
  return sprite(itemSprite(id), 'bag-art');
}

export function tradeIcon(id: string) {
  if (Object.hasOwn(toolFrames, id))
    return sprite(
      { atlas: 'trades', frame: toolFrames[id as keyof typeof toolFrames] },
      'trade-icon',
    );
  return Object.hasOwn(goods, id) ? sprite(itemSprite(id as Item), 'trade-icon') : '';
}
