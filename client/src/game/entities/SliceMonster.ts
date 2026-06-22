import Phaser from 'phaser';
import { GameConfig } from '../config/GameConfig';
import { GridMovementController, type GridMovementEvents } from '../movement/GridMovementController';
import { MovementValidator, type TileBlocker } from '../movement/MovementValidator';
import { GeometricPalette } from '../rendering/geometric-palette';
import type { TilePosition } from '../types/GridTypes';

export interface MonsterEntityOptions {
  scene: Phaser.Scene;
  id: string;
  type: string;
  start: TilePosition;
  validator: MovementValidator;
  maxHealth: number;
  attack: number;
  defense: number;
  tileSize?: number;
  random?: () => number;
}

export class MonsterEntity implements TileBlocker {
  public readonly id: string;
  public readonly type: string;
  public readonly attack: number;
  public readonly defense: number;
  public readonly blocksMovement = true;
  public isAlive = true;

  private readonly scene: Phaser.Scene;
  private readonly body: Phaser.GameObjects.Arc;
  private readonly nameText: Phaser.GameObjects.Text;
  private readonly controller: GridMovementController;
  private readonly healthBar: Phaser.GameObjects.Graphics;
  private readonly healthBarWidth = 28;
  private readonly random: () => number;
  private health: number;
  private readonly maxHealth: number;
  private wanderTimer: Phaser.Time.TimerEvent | null = null;

  constructor(options: MonsterEntityOptions) {
    this.id = options.id;
    this.type = options.type;
    this.attack = options.attack;
    this.defense = options.defense;
    this.maxHealth = options.maxHealth;
    this.health = options.maxHealth;
    this.random = options.random ?? Math.random;
    this.scene = options.scene;

    this.body = options.scene.add.circle(0, 0, 8, GeometricPalette.creature);
    this.body.setStrokeStyle(2, GeometricPalette.creatureOutline);

    this.nameText = options.scene.add.text(0, 0, this.type, {
      fontFamily: 'monospace',
      fontSize: '8px',
      color: '#c9d1d9',
      backgroundColor: 'rgba(0,0,0,0.55)',
      padding: { x: 2, y: 1 },
      resolution: 2,
    });
    this.nameText.setOrigin(0.5, 1);

    this.healthBar = options.scene.add.graphics();

    const events: GridMovementEvents = {
      onStepStart: (target) => {
        this.body.setDepth(target.tileY);
        this.nameText.setDepth(target.tileY + 0.1);
        this.healthBar.setDepth(target.tileY + 0.1);
      },
      onStepFinish: (position) => {
        this.body.setDepth(position.tileY);
        this.nameText.setDepth(position.tileY + 0.1);
        this.healthBar.setDepth(position.tileY + 0.1);
        this.syncUi();
      },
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
    this.healthBar.setDepth(options.start.tileY + 0.1);
    this.syncUi();
    this.scheduleWander();
  }

  public get position(): TilePosition {
    return this.controller.getPosition();
  }

  public get healthValue(): number {
    return this.health;
  }

  public get maxHealthValue(): number {
    return this.maxHealth;
  }

  public get gameObject(): Phaser.GameObjects.Arc {
    return this.body;
  }

  public setValidator(validator: MovementValidator): void {
    this.controller.setValidator(validator);
  }

  public applyDamage(amount: number): number {
    if (!this.isAlive) {
      return 0;
    }
    const effective = Math.max(0, amount);
    this.health = Math.max(0, this.health - effective);
    this.flashHit();
    if (this.health === 0) {
      this.die();
    } else {
      this.syncUi();
    }
    return effective;
  }

  public destroy(): void {
    this.wanderTimer?.remove();
    this.wanderTimer = null;
    this.body.destroy();
    this.nameText.destroy();
    this.healthBar.destroy();
  }

  private scheduleWander(): void {
    this.wanderTimer = this.scene.time.addEvent({
      delay: GameConfig.monsterWanderIntervalMs,
      loop: true,
      callback: () => this.wanderStep(),
    });
  }

  private wanderStep(): void {
    if (!this.isAlive || this.controller.isStepInFlight() || this.random() > GameConfig.monsterWanderChance) {
      return;
    }
    const directions = ['down', 'left', 'right', 'up'] as const;
    this.controller.tryStep(directions[Math.floor(this.random() * directions.length)]!);
  }

  private flashHit(): void {
    this.body.setFillStyle(GeometricPalette.attack);
    this.scene.time.delayedCall(100, () => {
      if (this.isAlive) {
        this.body.setFillStyle(GeometricPalette.creature);
      }
    });
  }

  private die(): void {
    this.isAlive = false;
    this.wanderTimer?.remove();
    this.wanderTimer = null;
    this.body.setFillStyle(GeometricPalette.corpse);
    this.scene.tweens.add({
      targets: [this.body, this.nameText, this.healthBar],
      alpha: 0,
      duration: GameConfig.monsterDeathMs,
    });
  }

  private syncUi(): void {
    const x = this.body.x;
    const y = this.body.y;
    this.nameText.setPosition(x, y - 10);

    const ratio = this.health / this.maxHealth;
    this.healthBar.clear();
    this.healthBar.fillStyle(0x000000, 0.6);
    this.healthBar.fillRect(x - this.healthBarWidth / 2 - 1, y - 18, this.healthBarWidth + 2, 4);
    this.healthBar.fillStyle(0x2ea043, 1);
    this.healthBar.fillRect(x - this.healthBarWidth / 2, y - 17, this.healthBarWidth * ratio, 2);
  }
}
