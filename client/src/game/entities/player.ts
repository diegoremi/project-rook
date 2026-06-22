import Phaser from 'phaser';
import { type DirectionName } from '../movement/Direction';
import { GeometricPalette } from '../rendering/geometric-palette';

const BODY_SIZE = 18;
const NAME_OFFSET_Y = -24;
const NAME_FONT_SIZE = '11px';

export class PlayerEntity {
  private readonly container: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Triangle;
  private readonly nameText: Phaser.GameObjects.Text;
  private currentDirection: DirectionName = 'down';
  private _isMoving = false;

  constructor(
    scene: Phaser.Scene,
    tileX: number,
    tileY: number,
    tileSize: number,
    _color: number,
    displayName: string,
  ) {
    const pixelX = tileX * tileSize + tileSize / 2;
    const pixelY = tileY * tileSize + tileSize / 2;

    this.body = scene.add.triangle(0, 0, 0, BODY_SIZE, BODY_SIZE / 2, 0, BODY_SIZE, BODY_SIZE, GeometricPalette.player);
    this.body.setStrokeStyle(2, GeometricPalette.playerOutline);
    this.body.setOrigin(0.5, 0.5);
    this.updateDirectionMarker();

    this.nameText = scene.add.text(0, NAME_OFFSET_Y, displayName, {
      fontFamily: 'monospace',
      fontSize: NAME_FONT_SIZE,
      color: '#c9d1d9',
      backgroundColor: '#161b22',
      padding: { x: 4, y: 2 },
    });
    this.nameText.setOrigin(0.5, 0.5);

    this.container = scene.add.container(pixelX, pixelY, [this.body, this.nameText]);
    this.updateDepth(tileSize);
  }

  public moveToTile(tileX: number, tileY: number, tileSize: number): void {
    this.container.setPosition(tileX * tileSize + tileSize / 2, tileY * tileSize + tileSize / 2);
    this.updateDepth(tileSize);
  }

  public setDirection(direction: DirectionName): void {
    this.currentDirection = direction;
    this.updateDirectionMarker();
  }

  public setMoving(moving: boolean): void {
    this._isMoving = moving;
    this.body.setAlpha(moving ? 0.8 : 1);
  }

  public get gameobject(): Phaser.GameObjects.Container {
    return this.container;
  }

  public get direction(): DirectionName {
    return this.currentDirection;
  }

  public get isMoving(): boolean {
    return this._isMoving;
  }

  public destroy(): void {
    this.container.destroy();
  }

  private updateDirectionMarker(): void {
    const angleByDirection: Record<DirectionName, number> = {
      up: 0,
      right: 90,
      down: 180,
      left: -90,
    };
    this.body.setAngle(angleByDirection[this.currentDirection]);
  }

  private updateDepth(tileSize: number): void {
    this.container.setDepth(this.container.y + tileSize / 2);
  }
}
