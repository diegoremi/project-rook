import { surface } from './havenreach';
import type { Tile } from './motion';
import dialogue from './villagers.json';

export type VillagerId = 'bran' | 'maren' | 'guardian';
export type VillagerLine = keyof (typeof dialogue)[number]['lines'];
export type VillagerRequest = {
  type: 'npc';
  id: VillagerId;
  action: 'talk' | 'topic1' | 'topic2' | 'topic3' | 'bye';
};
export type VillagerEvent = { type: 'npc'; id: VillagerId; line: VillagerLine };

export interface Villager {
  id: VillagerId;
  name: string;
  title: string;
  topics: readonly string[];
  tile: Tile;
  lines: Record<VillagerLine, string>;
}

export const villagers: readonly Villager[] = dialogue.map((entry) => {
  const { id } = entry;
  if (id !== 'bran' && id !== 'maren' && id !== 'guardian') throw Error('Unknown villager ' + id);
  return { ...entry, id, tile: surface.marker(id) };
});
