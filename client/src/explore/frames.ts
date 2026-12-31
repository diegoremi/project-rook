import type { Tile } from './motion';

// 3 columns (rest, left foot, right foot), 5 facings, then the next hero.
// Mirror the three east-facing poses to cover west without duplicating textures.
export function frameFor(hero: number, { x, y }: Tile, progress: number): number {
  const row = x === 0 ? (y > 0 ? 0 : 4) : 2 - y;
  const foot =
    progress < 0.06 || progress > 0.94 || Math.abs(progress - 0.5) < 0.08
      ? 0
      : progress < 0.5
        ? 1
        : 2;
  return hero * 15 + row * 3 + foot;
}
