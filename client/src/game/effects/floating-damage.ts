/**
 * Floating damage numbers.
 *
 * Spawns a text object at a world position, drifts it up, fades it out
 * and removes it. Lives in its own module so other systems (healing,
 * miss) can reuse it.
 */

import Phaser from 'phaser';

const RISE_PIXELS = 18;
const DURATION_MS = 700;

export function createFloatingDamage(
  scene: Phaser.Scene,
  pixelX: number,
  pixelY: number,
  amount: number,
  color: string = '#ffd166',
): void {
  const text = scene.add.text(pixelX, pixelY, `${amount}`, {
    fontFamily: 'monospace',
    fontSize: '10px',
    color,
    stroke: '#000000',
    strokeThickness: 2,
    resolution: 2,
  });
  text.setOrigin(0.5, 0.5);
  text.setDepth(9500);

  scene.tweens.add({
    targets: text,
    y: pixelY - RISE_PIXELS,
    alpha: 0,
    duration: DURATION_MS,
    ease: 'Cubic.Out',
    onComplete: () => text.destroy(),
  });
}
