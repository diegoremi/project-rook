import type Phaser from 'phaser';
import { tileToPixelX, tileToPixelY } from '../movement/TileMath';
import { type DirectionName } from '../movement/Direction';
import { GeometricPalette } from '../rendering/geometric-palette';

const BODY_SIZE = 18;
const NAME_OFFSET_Y = -24;
const NAME_FONT_SIZE = '11px';
const DEFAULT_MOVE_DURATION_MS = 200;
const ANGLE_BY_DIRECTION: Record<DirectionName, number> = { up: 0, right: 90, down: 180, left: -90 };

export class PlayerEntity {
  private readonly container: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Triangle;
  private readonly nameText: Phaser.GameObjects.Text;
  private _isMoving = false;
  private activeMove: Phaser.Tweens.Tween | null = null;

  constructor(
    scene: Phaser.Scene,
    tileX: number,
    tileY: number,
    tileSize: number,
    displayName: string,
  ) {
    const pixelX = tileToPixelX(tileX, tileSize);
    const pixelY = tileToPixelY(tileY, tileSize);

    this.body = scene.add.triangle(0, 0, 0, BODY_SIZE, BODY_SIZE / 2, 0, BODY_SIZE, BODY_SIZE, GeometricPalette.player);
    this.body.setStrokeStyle(2, GeometricPalette.playerOutline);
    this.body.setOrigin(0.5, 0.5);
    this.setDirection('down');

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

  public snapToTile(tileX: number, tileY: number, tileSize: number): void {
    this.activeMove?.stop();
    this.activeMove?.remove();
    this.activeMove = null;
    this.container.setPosition(tileToPixelX(tileX, tileSize), tileToPixelY(tileY, tileSize));
    this.updateDepth(tileSize);
  }

  public animateToTile(
    tileX: number,
    tileY: number,
    tileSize: number,
    durationMs: number = DEFAULT_MOVE_DURATION_MS,
  ): void {
    const targetX = tileToPixelX(tileX, tileSize);
    const targetY = tileToPixelY(tileY, tileSize);

    if (this.container.x === targetX && this.container.y === targetY) {
      return;
    }

    this.activeMove?.stop();
    this.activeMove?.remove();

    this.activeMove = this.container.scene.tweens.add({
      targets: this.container,
      x: targetX,
      y: targetY,
      duration: durationMs,
      ease: 'Linear',
      onUpdate: () => this.updateDepth(tileSize),
      onComplete: () => {
        this.activeMove = null;
        this.updateDepth(tileSize);
      },
    });
  }

  public setDirection(direction: DirectionName): void {
    this.body.setAngle(ANGLE_BY_DIRECTION[direction]);
  }

  public setMoving(moving: boolean): void {
    this._isMoving = moving;
    this.body.setAlpha(moving ? 0.8 : 1);
  }

  public get gameobject(): Phaser.GameObjects.Container {
    return this.container;
  }

  public get isMoving(): boolean {
    return this._isMoving;
  }

  public destroy(): void {
    this.activeMove?.stop();
    this.activeMove?.remove();
    this.container.destroy();
  }

  private updateDepth(tileSize: number): void {
    this.container.setDepth(this.container.y + tileSize / 2);
  }
}
