import Phaser from 'phaser';
import { GeometricPalette } from '../rendering/geometric-palette';

export class GroundItemEntity {
  private readonly container: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Rectangle;
  private readonly label: Phaser.GameObjects.Text;

  constructor(
    scene: Phaser.Scene,
    groundItemId: string,
    _itemId: string,
    itemName: string,
    quantity: number,
    tileX: number,
    tileY: number,
    tileSize: number,
    _colorHex: number,
  ) {
    const pixelX = tileX * tileSize + tileSize / 2;
    const pixelY = tileY * tileSize + tileSize / 2;

    this.body = scene.add.rectangle(0, 0, 12, 12, GeometricPalette.item);
    this.body.setAngle(45);
    this.body.setStrokeStyle(2, GeometricPalette.itemOutline);

    const labelText = quantity > 1 ? `${itemName} ×${quantity}` : itemName;
    this.label = scene.add.text(0, -16, labelText, {
      fontFamily: 'monospace',
      fontSize: '9px',
      color: '#e6edf3',
      backgroundColor: '#161b22',
      padding: { x: 2, y: 1 },
    });
    this.label.setOrigin(0.5, 0.5);

    this.container = scene.add.container(pixelX, pixelY, [this.body, this.label]);
    this.container.name = groundItemId;
  }

  public get groundItemId(): string {
    return this.container.name;
  }

  public get pixelX(): number {
    return this.container.x;
  }

  public get pixelY(): number {
    return this.container.y;
  }

  public get tileX(): number {
    return Math.round(this.container.x / 32 - 0.5);
  }

  public get tileY(): number {
    return Math.round(this.container.y / 32 - 0.5);
  }

  public destroy(): void {
    this.container.destroy();
  }
}
