import Phaser from 'phaser';
import { GameConfig } from '../config/GameConfig';
import { GridMovementController, type GridMovementEvents } from '../movement/GridMovementController';
import { type DirectionName } from '../movement/Direction';
import { MovementValidator, type TileBlocker } from '../movement/MovementValidator';
import { GeometricPalette } from '../rendering/geometric-palette';
import type { TilePosition } from '../types/GridTypes';

export interface PlayerEntityOptions {
  scene: Phaser.Scene;
  id: string;
  start: TilePosition;
  validator: MovementValidator;
  tileSize?: number;
  displayName?: string;
}

export class PlayerEntity implements TileBlocker {
  public readonly id: string;
  public readonly blocksMovement = true;
  public isAlive = true;

  private readonly body: Phaser.GameObjects.Triangle;
  private readonly nameText: Phaser.GameObjects.Text;
  private readonly controller: GridMovementController;
  private health: number;
  private readonly maxHealth: number;
  private readonly displayName: string;

  constructor(options: PlayerEntityOptions) {
    this.id = options.id;
    this.displayName = options.displayName ?? 'Wanderer';
    this.maxHealth = GameConfig.player.maxHealth;
    this.health = this.maxHealth;

    this.body = options.scene.add.triangle(0, 0, 0, 18, 9, 0, 18, 18, GeometricPalette.player);
    this.body.setStrokeStyle(2, GeometricPalette.playerOutline);
    this.body.setOrigin(0.5, 0.5);

    this.nameText = options.scene.add.text(0, 0, this.displayName, {
      fontFamily: 'monospace',
      fontSize: '8px',
      color: '#ffffff',
      backgroundColor: 'rgba(0,0,0,0.6)',
      padding: { x: 2, y: 1 },
      resolution: 2,
    });
    this.nameText.setOrigin(0.5, 1);

    const events: GridMovementEvents = {
      onStepStart: (target, direction) => {
        this.updateDirection(direction);
        this.body.setDepth(target.tileY);
        this.nameText.setDepth(target.tileY + 0.1);
        this.syncLabel();
      },
      onStepFinish: (position, direction) => {
        this.updateDirection(direction);
        this.body.setDepth(position.tileY);
        this.nameText.setDepth(position.tileY + 0.1);
        this.syncLabel();
      },
      onFacingChanged: (direction) => this.updateDirection(direction),
    };

    this.controller = new GridMovementController({
      scene: options.scene,
      target: this.body,
      entityId: this.id,
      start: options.start,
      validator: options.validator,
      events,
      tileSize: options.tileSize,
    });

    this.body.setDepth(options.start.tileY);
    this.nameText.setDepth(options.start.tileY + 0.1);
    this.updateDirection(this.controller.getFacing());
    this.syncLabel();
  }

  public get position(): TilePosition {
    return this.controller.getPosition();
  }

  public get direction(): DirectionName {
    return this.controller.getFacing();
  }

  public get tileInFront(): TilePosition {
    const position = this.controller.getPosition();
    const delta = GridMovementController.getDirectionDelta(this.controller.getFacing());
    return { tileX: position.tileX + delta.dx, tileY: position.tileY + delta.dy };
  }

  public get healthValue(): number {
    return this.health;
  }

  public get maxHealthValue(): number {
    return this.maxHealth;
  }

  public get displayNameText(): string {
    return this.displayName;
  }

  public get gameObject(): Phaser.GameObjects.Triangle {
    return this.body;
  }

  public tryStep(direction: DirectionName): boolean {
    return this.controller.tryStep(direction);
  }

  public isMoving(): boolean {
    return this.controller.isStepInFlight();
  }

  public setValidator(validator: MovementValidator): void {
    this.controller.setValidator(validator);
  }

  public applyDamage(amount: number): number {
    const effective = Math.max(0, amount);
    this.health = Math.max(0, this.health - effective);
    if (this.health === 0) {
      this.isAlive = false;
      this.body.setAlpha(0.35);
    }
    return effective;
  }

  public destroy(): void {
    this.body.destroy();
    this.nameText.destroy();
  }

  private updateDirection(direction: DirectionName): void {
    const angleByDirection: Record<DirectionName, number> = {
      up: 0,
      right: 90,
      down: 180,
      left: -90,
    };
    this.body.setAngle(angleByDirection[direction]);
  }

  private syncLabel(): void {
    this.nameText.setPosition(this.body.x, this.body.y - 12);
  }
}
