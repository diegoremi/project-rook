/**
 * Grid movement controller.
 *
 * A small, Phaser-aware but renderer-agnostic controller that owns the
 * rules of "one tile at a time" movement. The controller:
 *
 *   - exposes the entity's logical tile position,
 *   - exposes the entity's current visual pixel position,
 *   - runs a single in-flight tween from one tile to the next,
 *   - refuses to start a new step until the current one finishes,
 *   - listens to keyboard input and asks a `MovementValidator` whether
 *     each step is legal,
 *   - exposes a `facing` direction so combat and rendering can read it.
 *
 * The controller is intentionally not a subclass of `Phaser.Events.EventEmitter`
 * — the scene listens to the events it cares about (movement started, movement
 * finished, blocked) via a typed callback set.
 */

import Phaser from 'phaser';
import { GameConfig } from '../config/GameConfig';
import { DIRECTION_DELTAS, getTileInFront, type DirectionName } from './Direction';
import { tileToPixelX, tileToPixelY } from './TileMath';
import type { MovementValidator } from './MovementValidator';
import type { TilePosition } from '../types/GridTypes';

export interface GridMovementEvents {
  onStepStart?: (target: TilePosition, direction: DirectionName) => void;
  onStepFinish?: (position: TilePosition, direction: DirectionName) => void;
  onStepBlocked?: (target: TilePosition, direction: DirectionName) => void;
  onFacingChanged?: (direction: DirectionName) => void;
}

export type GridMovementTarget = Phaser.GameObjects.Components.Transform
  & Phaser.GameObjects.Components.Depth;

export class GridMovementController {
  private readonly scene: Phaser.Scene;
  private readonly target: GridMovementTarget;
  private readonly entityId: string;
  private readonly tileSize: number;
  private readonly stepMs: number;
  private validator: MovementValidator;
  private events: GridMovementEvents;

  private currentTile: TilePosition;
  private facing: DirectionName = 'down';
  private isMoving = false;
  private activeTween: Phaser.Tweens.Tween | null = null;

  constructor(options: {
    scene: Phaser.Scene;
    target: GridMovementTarget;
    entityId: string;
    start: TilePosition;
    validator: MovementValidator;
    events?: GridMovementEvents;
    tileSize?: number;
    stepMs?: number;
  }) {
    this.scene = options.scene;
    this.target = options.target;
    this.entityId = options.entityId;
    this.validator = options.validator;
    this.events = options.events ?? {};
    this.tileSize = options.tileSize ?? GameConfig.tileSize;
    this.stepMs = options.stepMs ?? GameConfig.moveStepMs;
    this.currentTile = { tileX: options.start.tileX, tileY: options.start.tileY };

    this.target.setPosition(
      tileToPixelX(this.currentTile.tileX, this.tileSize),
      tileToPixelY(this.currentTile.tileY, this.tileSize),
    );
  }

  public getPosition(): TilePosition {
    return { tileX: this.currentTile.tileX, tileY: this.currentTile.tileY };
  }

  public getFacing(): DirectionName {
    return this.facing;
  }

  public isStepInFlight(): boolean {
    return this.isMoving;
  }

  public setValidator(validator: MovementValidator): void {
    this.validator = validator;
  }

  public setEvents(events: GridMovementEvents): void {
    this.events = events;
  }

  public snapTo(position: TilePosition): void {
    if (this.activeTween) {
      this.activeTween.stop();
      this.activeTween = null;
    }
    this.isMoving = false;
    this.currentTile = { tileX: position.tileX, tileY: position.tileY };
    this.target.setPosition(
      tileToPixelX(this.currentTile.tileX, this.tileSize),
      tileToPixelY(this.currentTile.tileY, this.tileSize),
    );
  }

  public tryStep(direction: DirectionName): boolean {
    this.setFacing(direction);

    if (this.isMoving) {
      return false;
    }

    const target: TilePosition = getTileInFront(this.currentTile, direction);
    if (!this.validator.canMoveTo(target, this.entityId)) {
      this.events.onStepBlocked?.(target, direction);
      return false;
    }

    this.beginStep(target, direction);
    return true;
  }

  private setFacing(direction: DirectionName): void {
    if (this.facing === direction) {
      return;
    }
    this.facing = direction;
    this.events.onFacingChanged?.(direction);
  }

  private beginStep(target: TilePosition, direction: DirectionName): void {
    this.isMoving = true;
    this.events.onStepStart?.(target, direction);

    const fromX = this.target.x;
    const fromY = this.target.y;
    const toX = tileToPixelX(target.tileX, this.tileSize);
    const toY = tileToPixelY(target.tileY, this.tileSize);

    this.activeTween = this.scene.tweens.add({
      targets: this.target,
      x: toX,
      y: toY,
      duration: this.stepMs,
      ease: 'Linear',
      onComplete: () => {
        this.isMoving = false;
        this.activeTween = null;
        this.currentTile = { tileX: target.tileX, tileY: target.tileY };
        this.events.onStepFinish?.(this.currentTile, direction);
      },
    });

    // Keep the depth ordering in sync while moving so taller objects
    // rendered above still pass behind us correctly.
    this.target.setDepth(target.tileY);
    void fromX;
    void fromY;
  }

  public static getDirectionDelta(direction: DirectionName): { dx: number; dy: number } {
    return DIRECTION_DELTAS[direction];
  }
}
