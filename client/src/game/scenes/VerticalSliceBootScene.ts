import Phaser from 'phaser';

/** Asset-free boot scene for the standalone geometry slice. */
export class VerticalSliceBootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'VerticalSliceBootScene' });
  }

  public create(): void {
    this.scene.start('VerticalSliceScene');
  }
}
