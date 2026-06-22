import Phaser from 'phaser';
import { GeometricPalette } from '../rendering/geometric-palette';

const TILE_SIZE = 32;

export class NpcEntity {
  public readonly gameobject: Phaser.GameObjects.Container;
  public readonly nameText: Phaser.GameObjects.Text;
  public readonly body: Phaser.GameObjects.Rectangle;
  public readonly highlight: Phaser.GameObjects.Rectangle;
  public readonly npcId: string;
  public readonly name: string;
  public pixelX: number;
  public pixelY: number;

  constructor(
    scene: Phaser.Scene,
    npcId: string,
    name: string,
    _colorHex: string,
    x: number,
    y: number,
  ) {
    this.npcId = npcId;
    this.name = name;
    this.pixelX = x * TILE_SIZE + TILE_SIZE / 2;
    this.pixelY = y * TILE_SIZE + TILE_SIZE / 2;

    this.gameobject = scene.add.container(this.pixelX, this.pixelY);
    this.gameobject.setDepth(this.pixelY + TILE_SIZE / 2);

    this.highlight = scene.add.rectangle(0, 0, TILE_SIZE, TILE_SIZE, GeometricPalette.npc, 0);
    this.highlight.setStrokeStyle(2, GeometricPalette.npc, 0);
    this.gameobject.add(this.highlight);

    this.body = scene.add.rectangle(0, 0, 18, 18, GeometricPalette.npc);
    this.body.setAngle(45);
    this.body.setStrokeStyle(2, 0xfff3bf);
    this.gameobject.add(this.body);

    this.nameText = scene.add.text(0, -TILE_SIZE / 2 - 4, name, {
      fontFamily: 'monospace',
      fontSize: '10px',
      color: '#ffffff',
      backgroundColor: '#161b22',
      padding: { x: 4, y: 2 },
    }).setOrigin(0.5);
    this.gameobject.add(this.nameText);
  }

  public setHighlighted(active: boolean): void {
    this.highlight.setStrokeStyle(2, GeometricPalette.npc, active ? 0.9 : 0);
  }

  public destroy(): void {
    this.gameobject.destroy();
  }
}
