/**
 * One-shot effect player.
 *
 * Spawns a one-shot geometric slash, fades it out, and removes it. Effects
 * are independent of physics and never block input.
 */

import Phaser from 'phaser';
import { GeometricPalette } from '../rendering/geometric-palette';

export class EffectPlayer {
  private readonly scene: Phaser.Scene;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  public playAttackSlash(pixelX: number, pixelY: number, direction: 'horizontal' | 'vertical' = 'vertical'): void {
    const slash = this.scene.add.rectangle(pixelX, pixelY, 28, 5, GeometricPalette.attack);
    slash.setStrokeStyle(1, 0xffffff);
    slash.setDepth(9000);
    if (direction === 'horizontal') {
      slash.setAngle(90);
    }
    this.scene.tweens.add({
      targets: slash,
      alpha: 0,
      scaleX: 1.5,
      duration: 180,
      ease: 'Cubic.Out',
      onComplete: () => slash.destroy(),
    });
  }
}
