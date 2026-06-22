import Phaser from 'phaser';
import type { TileBlocker } from '../movement/MovementValidator';
import { GeometricPalette } from '../rendering/geometric-palette';
import type { TilePosition } from '../types/GridTypes';

export interface WorldItemOptions {
  scene: Phaser.Scene;
  id: string;
  itemId: string;
  itemName: string;
  quantity: number;
  start: TilePosition;
  tileSize: number;
}

export class WorldItem implements TileBlocker {
  public readonly id: string;
  public readonly itemId: string;
  public readonly itemName: string;
  public readonly quantity: number;
  public readonly blocksMovement = false;
  public isAlive = true;
  public position: TilePosition;

  private readonly body: Phaser.GameObjects.Rectangle;
  private readonly label: Phaser.GameObjects.Text;

  constructor(options: WorldItemOptions) {
    this.id = options.id;
    this.itemId = options.itemId;
    this.itemName = options.itemName;
    this.quantity = options.quantity;
    this.position = { tileX: options.start.tileX, tileY: options.start.tileY };

    const x = this.position.tileX * options.tileSize + options.tileSize / 2;
    const y = this.position.tileY * options.tileSize + options.tileSize / 2;
    this.body = options.scene.add.rectangle(x, y, 9, 9, GeometricPalette.item);
    this.body.setAngle(45);
    this.body.setStrokeStyle(1, GeometricPalette.itemOutline);
    this.body.setDepth(this.position.tileY);

    this.label = options.scene.add.text(x, y - 8, this.itemName, {
      fontFamily: 'monospace',
      fontSize: '7px',
      color: '#e2c5ff',
      backgroundColor: 'rgba(0,0,0,0.55)',
      padding: { x: 2, y: 0 },
      resolution: 2,
    });
    this.label.setOrigin(0.5, 1);
    this.label.setDepth(this.position.tileY);

    options.scene.tweens.add({
      targets: this.body,
      y: y - 2,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
  }

  public get gameObject(): Phaser.GameObjects.Rectangle {
    return this.body;
  }

  public destroy(): void {
    this.body.destroy();
    this.label.destroy();
  }
}
