import Phaser from 'phaser';

/** Loads map data only; all visuals are generated from Phaser primitives. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  public preload(): void {
    this.load.tilemapTiledJSON('harbor-village', '/content/maps/harbor-village.json');
  }

  public create(): void {
    this.scene.start('GameScene');
  }
}
