import type Phaser from 'phaser';
import type { Tile } from './motion';

export const HERO_FRAME = 56;

// Every player uses the same footprint, with the feet on the tile center.
export function heroImage(scene: Phaser.Scene) {
  return scene.add
    .image(0, 0, 'heroes', 0)
    .setOrigin(0.5, 54 / HERO_FRAME)
    .setScale(1.16);
}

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
