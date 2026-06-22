import type { Direction } from '../networking/contracts';

const KEY_TO_DIRECTION: Readonly<Record<string, Direction>> = {
  KeyW: 'North',
  ArrowUp: 'North',
  KeyS: 'South',
  ArrowDown: 'South',
  KeyD: 'East',
  ArrowRight: 'East',
  KeyA: 'West',
  ArrowLeft: 'West',
};

export function mapKeyToDirection(code: string): Direction | null {
  return KEY_TO_DIRECTION[code] ?? null;
}

export const MOVEMENT_KEYS: readonly string[] = Object.keys(KEY_TO_DIRECTION);
