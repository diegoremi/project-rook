import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Bags } from '../src/explore/bags';
import { surface } from '../src/explore/havenreach';
import { InventoryStore } from '../src/explore/inventory-store';
import { goods, stack, type Item } from '../src/explore/loot';
import { itemSprite, toolFrames, tradeIcon } from '../src/explore/trade-icons';

const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!;
const action = (name: string) => button(`[data-act="${name}"]`);
const item = (id: Item) => button(`[data-side="pack"] .bag-grid [aria-label^="${goods[id].name}"]`);

describe('Profession items and tools', () => {
  let store: InventoryStore;
  let bags: Bags;
  const open = vi.fn();
  const eat = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    store = new InventoryStore();
    bags = new Bags(vi.fn(), store, vi.fn(), { open, eat });
  });
  afterEach(() => {
    bags.dispose();
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('shows permanent tools independently of the backpack and the hook only to its owner', () => {
    store.loot.skills[1].hook = true;
    store.loot.packs[0].fill(stack('trout', 99));
    store.loot.packs[2] = [];
    const before = store.loot.serialize();
    bags.toggle();
    for (let hero = 0; hero < 4; hero++) {
      bags.select(hero);
      expect(action('trades').title).toContain('Pico y caña');
      expect(action('trades').querySelectorAll('.trades-art')).toHaveLength(hero === 1 ? 3 : 2);
    }
    action('trades').click();
    expect(open).toHaveBeenCalledOnce();
    expect(bags.opened).toBe(false);
    expect(store.loot.serialize()).toBe(before);
  });

  it.each(['satchel', 'greatBag'] as const)(
    'opens and recovers a %s with its last slot intact',
    (id) => {
      const bag = stack(id);
      bag.inside![goods[id].size - 1] = stack('iron', 2);
      store.loot.packs[0][3] = bag;
      bags.toggle();
      item(id).click();
      expect(document.querySelectorAll('[data-side="pack"] .bag-grid .bag-cell')).toHaveLength(
        goods[id].size,
      );
      expect(item('iron').title).toContain('2');
      action('back').click();
      action('manual').click();
      item(id).click();
      action('place').click();
      const ref = { side: 'ground', id: 0, tile: surface.spawn } as const;
      bags.place(ref);
      bags.openGround(ref);
      action('recover').click();
      item(id).click();
      expect(item('iron').title).toContain('2');
    },
  );

  it('requests one meal from the worn pack without decrementing locally or consuming stash food', () => {
    const stew = stack('stew', 2);
    store.loot.packs[0][2]!.inside![0] = stew;
    store.loot.stash[0] = stack('stew');
    bags.toggle();
    item('pouch').click();
    item('stew').click();
    expect(document.querySelector('.bag-controls .item-details')?.textContent).toContain('5 min');
    action('eat').click();
    expect(eat).toHaveBeenCalledWith('stew');
    expect(stew.count).toBe(2);
    expect(action('eat')).toBeNull();
    button('[data-storage="stash"]').click();
    item('stew').click();
    expect(action('eat')).toBeNull();
    expect(eat).toHaveBeenCalledOnce();
  });

  it('separates equal frame indices in the equipment, loot and profession sheets', () => {
    expect(itemSprite('leatherBoots')).toEqual({ atlas: 'gear', frame: 16 });
    expect(itemSprite('pouch')).toEqual({ atlas: 'loot', frame: 12 });
    const frames = (
      ['copper', 'iron', 'trout', 'roast', 'smoked', 'stew', 'satchel', 'greatBag'] as const
    ).map((id) => {
      const sprite = itemSprite(id);
      expect(sprite.atlas).toBe('trades');
      return sprite.frame;
    });
    expect(frames).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(Object.values(toolFrames)).toEqual([8, 9, 10, 11, 12]);
    expect(tradeIcon('unknown')).toBe('');
  });
});
