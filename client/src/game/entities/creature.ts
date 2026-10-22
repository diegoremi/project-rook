import Phaser from 'phaser';
import { GeometricPalette } from '../rendering/geometric-palette';

const BODY_RADIUS = 10;
const HEALTH_BAR_WIDTH = 28;
const HEALTH_BAR_HEIGHT = 4;
const HEALTH_BAR_OFFSET_Y = -22;
const NAME_OFFSET_Y = -32;
const NAME_FONT_SIZE = '10px';
const INITIAL_MOVE_DURATION_MS = 180;
const MIN_MOVE_DURATION_MS = 120;
const MAX_MOVE_DURATION_MS = 500;
const MOVE_SETTLE_TIME_MS = 20;

export type CreatureDirection = 'down' | 'left' | 'right' | 'up';

export function serverDirectionToCreatureDirection(direction: string): CreatureDirection {
  switch (direction) {
    case 'North': return 'up';
    case 'South': return 'down';
    case 'East': return 'right';
    case 'West': return 'left';
    default: return 'down';
  }
}

export class CreatureEntity {
  private readonly scene: Phaser.Scene;
  private readonly container: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Arc;
  private readonly nameText: Phaser.GameObjects.Text;
  private readonly healthBarBg: Phaser.GameObjects.Rectangle;
  private readonly healthBarFill: Phaser.GameObjects.Rectangle;
  private readonly maxHealth: number;
  private currentHealth: number;
  private activeMove: Phaser.Tweens.Tween | null = null;
  private lastMoveAt: number | null = null;

  constructor(
    scene: Phaser.Scene,
    creatureId: string,
    _definitionId: string,
    name: string,
    tileX: number,
    tileY: number,
    tileSize: number,
    health: number,
    maxHealth: number,
    _serverDirection: string,
  ) {
    this.scene = scene;
    this.maxHealth = maxHealth;
    this.currentHealth = health;

    const { x, y } = tileCenter(tileX, tileY, tileSize);
    this.body = scene.add.circle(0, 0, BODY_RADIUS, GeometricPalette.creature);
    this.body.setStrokeStyle(2, GeometricPalette.creatureOutline);

    this.healthBarBg = scene.add.rectangle(0, HEALTH_BAR_OFFSET_Y, HEALTH_BAR_WIDTH, HEALTH_BAR_HEIGHT, 0x000000);
    this.healthBarFill = scene.add.rectangle(
      -HEALTH_BAR_WIDTH / 2,
      HEALTH_BAR_OFFSET_Y,
      HEALTH_BAR_WIDTH,
      HEALTH_BAR_HEIGHT,
      0x2ea043,
    );
    this.healthBarFill.setOrigin(0, 0.5);

    this.nameText = scene.add.text(0, NAME_OFFSET_Y, name, {
      fontFamily: 'monospace',
      fontSize: NAME_FONT_SIZE,
      color: '#c9d1d9',
      backgroundColor: '#161b22',
      padding: { x: 3, y: 1 },
    });
    this.nameText.setOrigin(0.5, 0.5);

    this.container = scene.add.container(x, y, [
      this.body,
      this.healthBarBg,
      this.healthBarFill,
      this.nameText,
    ]);
    this.container.name = creatureId;
    this.updateDepth(tileSize);
    this.updateHealthBar();
  }

  public moveToTile(tileX: number, tileY: number, tileSize: number, _serverDirection: string): void {
    const target = tileCenter(tileX, tileY, tileSize);
    const now = this.scene.time.now;
    const elapsed = this.lastMoveAt === null ? null : now - this.lastMoveAt;
    const duration = elapsed === null
      ? INITIAL_MOVE_DURATION_MS
      : Math.min(MAX_MOVE_DURATION_MS, Math.max(MIN_MOVE_DURATION_MS, elapsed - MOVE_SETTLE_TIME_MS));
    this.lastMoveAt = now;

    this.activeMove?.stop();
    this.activeMove?.remove();
    this.activeMove = null;

    if (this.container.x === target.x && this.container.y === target.y) {
      return;
    }

    this.body.setAlpha(0.75);
    this.activeMove = this.scene.tweens.add({
      targets: this.container,
      x: target.x,
      y: target.y,
      duration,
      ease: 'Linear',
      onUpdate: () => this.updateDepth(tileSize),
      onComplete: () => {
        this.activeMove = null;
        this.body.setAlpha(1);
        this.updateDepth(tileSize);
      },
    });
  }

  public setHealth(health: number): void {
    this.currentHealth = health;
    this.updateHealthBar();
  }

  public get creatureId(): string {
    return this.container.name;
  }

  public get pixelX(): number {
    return this.container.x;
  }

  public get pixelY(): number {
    return this.container.y;
  }

  public setHighlighted(highlighted: boolean): void {
    this.body.setStrokeStyle(2, highlighted ? 0xffffff : GeometricPalette.creatureOutline);
  }

  public destroy(): void {
    this.activeMove?.stop();
    this.activeMove?.remove();
    this.container.destroy();
  }

  private updateDepth(tileSize: number): void {
    this.container.setDepth(this.container.y + tileSize / 2);
  }

  private updateHealthBar(): void {
    const ratio = Math.max(0, this.currentHealth / this.maxHealth);
    this.healthBarFill.width = HEALTH_BAR_WIDTH * ratio;

    if (ratio > 0.5) {
      this.healthBarFill.fillColor = 0x2ea043;
    } else if (ratio > 0.25) {
      this.healthBarFill.fillColor = 0xd29922;
    } else {
      this.healthBarFill.fillColor = 0xf85149;
    }
  }
}

function tileCenter(tileX: number, tileY: number, tileSize: number): { x: number; y: number } {
  return {
    x: tileX * tileSize + tileSize / 2,
    y: tileY * tileSize + tileSize / 2,
  };
}
