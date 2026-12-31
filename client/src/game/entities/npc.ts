import type Phaser from 'phaser';
import { tileToPixelX, tileToPixelY } from '../movement/TileMath';
import { GeometricPalette } from '../rendering/geometric-palette';

export class NpcEntity {
  public readonly gameobject: Phaser.GameObjects.Container;
  public readonly nameText: Phaser.GameObjects.Text;
  public readonly body: Phaser.GameObjects.Rectangle;
  public readonly npcId: string;
  public readonly name: string;
  public readonly pixelX: number;
  public readonly pixelY: number;

  constructor(
    scene: Phaser.Scene,
    npcId: string,
    name: string,
    public readonly tileX: number,
    public readonly tileY: number,
    tileSize: number,
  ) {
    this.npcId = npcId;
    this.name = name;
    this.pixelX = tileToPixelX(tileX, tileSize);
    this.pixelY = tileToPixelY(tileY, tileSize);

    this.gameobject = scene.add.container(this.pixelX, this.pixelY);
    this.gameobject.setDepth(this.pixelY + tileSize / 2);

    this.body = scene.add.rectangle(0, 0, 18, 18, GeometricPalette.npc);
    this.body.setAngle(45);
    this.body.setStrokeStyle(2, 0xfff3bf);
    this.gameobject.add(this.body);

    this.nameText = scene.add.text(0, -tileSize / 2 - 4, name, {
      fontFamily: 'monospace',
      fontSize: '10px',
      color: '#ffffff',
      backgroundColor: '#161b22',
      padding: { x: 4, y: 2 },
    }).setOrigin(0.5);
    this.gameobject.add(this.nameText);
  }

  public destroy(): void {
    this.gameobject.destroy();
  }
}
