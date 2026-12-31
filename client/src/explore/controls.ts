import { mapKeyToDirection } from '../input/movement-input';
import type { Motion, Tile } from './motion';

const cardinal = { North: [0, -1], South: [0, 1], West: [-1, 0], East: [1, 0] };
const extra: Record<string, number[]> = {
  KeyQ: [-1, -1],
  KeyE: [1, -1],
  KeyZ: [-1, 1],
  KeyC: [1, 1],
  Numpad7: [-1, -1],
  Numpad8: [0, -1],
  Numpad9: [1, -1],
  Numpad4: [-1, 0],
  Numpad6: [1, 0],
  Numpad1: [-1, 1],
  Numpad2: [0, 1],
  Numpad3: [1, 1],
  Home: [-1, -1],
  PageUp: [1, -1],
  End: [-1, 1],
  PageDown: [1, 1],
};

export function vectorFor(code: string): number[] | undefined {
  const direction = mapKeyToDirection(code);
  return direction ? cardinal[direction] : extra[code];
}

export function combine(keys: Set<string>): Tile {
  let x = 0,
    y = 0;
  for (const code of keys) {
    const v = vectorFor(code);
    if (v) {
      x += v[0];
      y += v[1];
    }
  }
  return { x: Math.sign(x), y: Math.sign(y) };
}

// Give the second key of a diagonal chord a moment to arrive before committing a tile.
export class WalkingKeys {
  private readonly held = new Set<string>();
  private pending: number | undefined;

  constructor(
    private readonly motion: Pick<Motion, 'stop' | 'steer' | 'moving'>,
    private readonly preview?: (x: number, y: number) => void,
  ) {}

  public press(code: string): void {
    this.held.add(code);
    if (this.held.size === 1 && !this.motion.moving && mapKeyToDirection(code)) {
      // Start drawing now, but allow a second key to turn this into one diagonal.
      const { x, y } = combine(this.held);
      this.preview?.(x, y);
      this.pending = window.setTimeout(() => this.apply(), 26);
    } else this.apply();
  }

  public release(code: string): void {
    if (!this.held.has(code)) return;
    if (this.pending !== undefined) this.apply();
    this.held.delete(code);
    this.apply();
  }

  public clear(): void {
    this.held.clear();
    window.clearTimeout(this.pending);
    this.pending = undefined;
    this.motion.stop();
  }

  public releaseAll(): void {
    this.held.clear();
    window.clearTimeout(this.pending);
    this.pending = undefined;
    this.motion.steer(0, 0);
  }

  private apply(): void {
    window.clearTimeout(this.pending);
    this.pending = undefined;
    const { x, y } = combine(this.held);
    this.motion.steer(x, y);
  }
}
