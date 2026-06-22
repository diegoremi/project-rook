import Phaser from 'phaser';
import { GeometricPalette } from '../rendering/geometric-palette';

const CORPSE_SIZE = 20;
const CORPSE_COLOR = GeometricPalette.corpse;
const CORPSE_BORDER = GeometricPalette.corpseOutline;

export class CorpseEntity {
  private readonly container: Phaser.GameObjects.Container;
  private readonly sprite: Phaser.GameObjects.Rectangle;
  private readonly nameText: Phaser.GameObjects.Text;

  constructor(
    scene: Phaser.Scene,
    corpseId: string,
    creatureName: string,
    tileX: number,
    tileY: number,
    tileSize: number,
  ) {
    const pixelX = tileX * tileSize + tileSize / 2;
    const pixelY = tileY * tileSize + tileSize / 2;

    this.sprite = scene.add.rectangle(0, 0, CORPSE_SIZE, CORPSE_SIZE, CORPSE_COLOR);
    this.sprite.setStrokeStyle(2, CORPSE_BORDER);

    this.nameText = scene.add.text(0, -18, creatureName, {
      fontFamily: 'monospace',
      fontSize: '9px',
      color: '#8b949e',
      backgroundColor: '#161b22',
      padding: { x: 2, y: 1 },
    });
    this.nameText.setOrigin(0.5, 0.5);

    this.container = scene.add.container(pixelX, pixelY, [this.sprite, this.nameText]);
    this.container.name = corpseId;
  }

  public get corpseId(): string {
    return this.container.name;
  }

  public get pixelX(): number {
    return this.container.x;
  }

  public get pixelY(): number {
    return this.container.y;
  }

  public destroy(): void {
    this.container.destroy();
  }
}
