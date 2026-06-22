export type CombatInputAction = 'attack' | 'cycle-target' | 'none';

export function resolveCombatInputKey(key: string, hasTarget: boolean): CombatInputAction {
  if (key === ' ' || key === 'Space') {
    return hasTarget ? 'attack' : 'none';
  }

  if (key === 'Tab') {
    return 'cycle-target';
  }

  return 'none';
}
