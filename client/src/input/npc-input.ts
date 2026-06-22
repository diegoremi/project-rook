export type NpcInputAction = 'interact' | 'none';

export function resolveNpcInputKey(key: string): NpcInputAction {
  if (key === 't' || key === 'T') {
    return 'interact';
  }
  return 'none';
}
