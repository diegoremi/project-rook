import type Phaser from 'phaser';
import { tileToPixelX, tileToPixelY } from '../movement/TileMath';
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
    public readonly tileX: number,
    public readonly tileY: number,
    tileSize: number,
  ) {
    const pixelX = tileToPixelX(tileX, tileSize);
    const pixelY = tileToPixelY(tileY, tileSize);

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

  public destroy(): void {
    this.container.destroy();
  }
}
