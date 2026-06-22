/**
 * The vertical slice scene.
 *
 * Renders a small geometric map, a controllable player, a wandering
 * creature and a single pickup. The scene wires up:
 *
 *   - a 20×20 geometric tilemap built in code from `WorldMap`,
 *   - the player entity + grid movement controller,
 *   - the monster entity with passive wandering AI,
 *   - the world item entity and the in-memory inventory,
 *   - a `CombatSystem` for melee attacks (Space) and a geometric effect,
 *   - the HUD (HP bar, last pickup, transient message),
 *   - the network DTO adapter (no live connection yet).
 *
 * The scene is the only place that subscribes to Phaser events and
 * pushes them into the higher-level systems. Everything else is pure
 * TypeScript and unit-testable.
 */

import Phaser from 'phaser';
import { TILE_SIZE } from '../config/geometry';
import { GameConfig } from '../config/GameConfig';
import { COLLISION_MAP, GROUND_MAP, PLAYER_SPAWN, SLIME_SPAWN, COIN_SPAWN, WORLD_HEIGHT, WORLD_WIDTH } from '../maps/WorldMap';
import { COLLIDING_TILES, WorldTileIds, type WorldTileId } from '../maps/WorldTileIds';
import { PlayerEntity } from '../entities/SlicePlayer';
import { MonsterEntity } from '../entities/SliceMonster';
import { WorldItem } from '../entities/SliceWorldItem';
import { Inventory } from '../inventory/Inventory';
import { CombatSystem } from '../combat/CombatSystem';
import { EffectPlayer } from '../effects/EffectPlayer';
import { createFloatingDamage } from '../effects/floating-damage';
import { Hud } from '../ui/Hud';
import { MovementValidator, type TileBlocker } from '../movement/MovementValidator';
import { GameStateAdapter } from '../network/GameStateAdapter';
import type { DirectionName } from '../movement/Direction';
import { GeometricPalette } from '../rendering/geometric-palette';

const PLAYER_ID = 'player-local';
const SLIME_ID = 'slime-1';
const COIN_ID = 'coin-1';

const KEY_TO_DIRECTION: Readonly<Record<string, DirectionName>> = {
  KeyW: 'up',
  KeyA: 'left',
  KeyS: 'down',
  KeyD: 'right',
  ArrowUp: 'up',
  ArrowLeft: 'left',
  ArrowDown: 'down',
  ArrowRight: 'right',
};

export class VerticalSliceScene extends Phaser.Scene {
  private readonly tileSize = TILE_SIZE;
  private readonly inventory: Inventory;
  private readonly combat: CombatSystem;
  private readonly adapter: GameStateAdapter;
  private readonly validator: MovementValidator;
  private effectPlayer!: EffectPlayer;
  private hud!: Hud;

  private player!: PlayerEntity;
  private slime!: MonsterEntity;
  private worldItem: WorldItem | null = null;
  private cursorKeys!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasdKeys!: Record<DirectionName, Phaser.Input.Keyboard.Key>;
  private attackClock: () => number = () => this.time.now;

  constructor() {
    super({ key: 'VerticalSliceScene' });

    this.inventory = new Inventory(GameConfig.inventoryCapacity);
    this.validator = new MovementValidator(COLLISION_MAP, []);
    this.combat = new CombatSystem({
      cooldownMs: GameConfig.attackCooldownMs,
    });
    this.adapter = new GameStateAdapter();

    this.wasdKeys = {} as Record<DirectionName, Phaser.Input.Keyboard.Key>;
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#0d1117');
    this.cameras.main.setRoundPixels(true);
    this.cameras.main.setZoom(GameConfig.cameraZoom);
    this.cameras.main.setBounds(0, 0, WORLD_WIDTH * this.tileSize, WORLD_HEIGHT * this.tileSize);

    this.player = new PlayerEntity({
      scene: this,
      id: PLAYER_ID,
      start: PLAYER_SPAWN,
      validator: this.validator,
      tileSize: this.tileSize,
      displayName: 'Wanderer',
    });

    this.slime = new MonsterEntity({
      scene: this,
      id: SLIME_ID,
      type: 'slime',
      start: SLIME_SPAWN,
      validator: this.validator,
      tileSize: this.tileSize,
      maxHealth: GameConfig.monster.slime.maxHealth,
      attack: GameConfig.monster.slime.attack,
      defense: GameConfig.monster.slime.defense,
    });

    // The HUD and EffectPlayer are wired only after the player/slime exist
    // so the HUD can read their stats and the effect layer sits above the
    // world sprites by default.
    this.effectPlayer = new EffectPlayer(this);
    this.hud = new Hud(this);

    this.buildLayers();
    this.spawnWorldItem();

    this.refreshValidator();

    this.input.keyboard!.on('keydown', (event: KeyboardEvent) => this.handleKeyDown(event));
    this.cursorKeys = this.input.keyboard!.createCursorKeys();
    this.wasdKeys.up = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.W);
    this.wasdKeys.left = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this.wasdKeys.down = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.S);
    this.wasdKeys.right = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.D);

    this.cameras.main.startFollow(this.player.gameObject, true, 0.15, 0.15);
    this.cameras.main.setLerp(0.15, 0.15);

    this.hud.bindPlayer(this.player);
    this.hud.setHealth(this.player.healthValue, this.player.maxHealthValue);
    this.hud.bindInventory(this.inventory);
    this.hud.showMessage('Use WASD/Arrows · Space attacks · E to interact', 3000);
  }

  public override update(): void {
    this.handleContinuousInput();
    this.checkPickupOnStep();
  }

  public getDebugSnapshot(): {
    player: ReturnType<GameStateAdapter['toPlayerDto']>;
    monster: ReturnType<GameStateAdapter['toMonsterDto']>;
    item: ReturnType<GameStateAdapter['toWorldItemDto']> | null;
    inventory: ReadonlyArray<{ itemId: string; itemName: string; quantity: number }>;
  } {
    return {
      player: this.adapter.toPlayerDto(this.player),
      monster: this.adapter.toMonsterDto(this.slime),
      item: this.worldItem ? this.adapter.toWorldItemDto(this.worldItem) : null,
      inventory: this.inventory.getEntries().map((entry) => ({
        itemId: entry.itemId,
        itemName: entry.itemName,
        quantity: entry.quantity,
      })),
    };
  }

  private buildLayers(): void {
    const backgroundGfx = this.add.graphics();
    backgroundGfx.setDepth(-10);
    backgroundGfx.fillStyle(0x0d1117, 1);
    backgroundGfx.fillRect(0, 0, WORLD_WIDTH * this.tileSize, WORLD_HEIGHT * this.tileSize);

    const tiles = this.add.graphics();
    tiles.setDepth(-5);

    for (let y = 0; y < WORLD_HEIGHT; y++) {
      const row = GROUND_MAP[y]!;
      for (let x = 0; x < WORLD_WIDTH; x++) {
        const tile = row[x]!;
        tiles.fillStyle(colorForWorldTile(tile), 1);
        tiles.fillRect(x * this.tileSize, y * this.tileSize, this.tileSize, this.tileSize);
        if (COLLIDING_TILES.has(tile)) {
          tiles.lineStyle(1, GeometricPalette.obstacleOutline, 1);
          tiles.strokeRect(x * this.tileSize + 1, y * this.tileSize + 1, this.tileSize - 2, this.tileSize - 2);
        }
      }
    }
  }

  private spawnWorldItem(): void {
    this.worldItem = new WorldItem({
      scene: this,
      id: COIN_ID,
      itemId: 'gold-coin',
      itemName: 'Gold Coin',
      quantity: 5,
      start: COIN_SPAWN,
      tileSize: this.tileSize,
    });
  }

  private refreshValidator(): void {
    const blockers: TileBlocker[] = [this.player, this.slime];
    if (this.worldItem && this.worldItem.isAlive) {
      blockers.push(this.worldItem);
    }
    const validator = new MovementValidator(COLLISION_MAP, blockers);
    this.player.setValidator(validator);
    this.slime.setValidator(validator);
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (event.code === 'Space') {
      event.preventDefault();
      this.tryAttack();
      return;
    }
    if (event.code === 'KeyE') {
      event.preventDefault();
      this.tryInteract();
      return;
    }
    if (event.code === 'Escape') {
      event.preventDefault();
      this.events.emit('vertical-slice-exit');
      return;
    }
  }

  private handleContinuousInput(): void {
    if (this.player.isMoving()) {
      return;
    }
    let direction: DirectionName | null = null;
    if (this.cursorKeys.left?.isDown || this.wasdKeys.left?.isDown) direction = 'left';
    else if (this.cursorKeys.right?.isDown || this.wasdKeys.right?.isDown) direction = 'right';
    else if (this.cursorKeys.up?.isDown || this.wasdKeys.up?.isDown) direction = 'up';
    else if (this.cursorKeys.down?.isDown || this.wasdKeys.down?.isDown) direction = 'down';
    if (direction === null) {
      return;
    }
    this.player.tryStep(direction);
  }

  private tryAttack(): void {
    if (this.combat.remainingCooldownMs(this.attackClock()) > 0) {
      this.hud.showMessage('Not ready yet', 600);
      return;
    }
    const outcome = this.combat.resolveAttack(
      {
        id: this.player.id,
        position: this.player.position,
        direction: this.player.direction,
        health: this.player.healthValue,
        maxHealth: this.player.maxHealthValue,
        attack: GameConfig.player.attack,
        defense: GameConfig.player.defense,
        isAlive: this.player.isAlive,
      },
      [
        {
          id: this.slime.id,
          position: this.slime.position,
          direction: 'down',
          health: this.slime.healthValue,
          maxHealth: this.slime.maxHealthValue,
          attack: this.slime.attack,
          defense: this.slime.defense,
          isAlive: this.slime.isAlive,
        },
      ],
      this.attackClock(),
    );

    this.spawnSlashEffect(outcome.hit);

    if (!outcome.hit) {
      if (outcome.reason === 'no-target') {
        this.hud.showMessage('Swing… no target', 500);
      } else if (outcome.reason === 'cooldown') {
        this.hud.showMessage('Recovering…', 400);
      }
      return;
    }

    this.slime.applyDamage(outcome.damage);
    createFloatingDamage(this, this.slime.gameObject.x, this.slime.gameObject.y - 8, outcome.damage, '#ffd166');

    if (this.slime.healthValue === 0) {
      this.hud.showMessage('Slime defeated!', 1500);
      this.refreshValidator();
    }
  }

  private spawnSlashEffect(hit: boolean): void {
    const inFront = this.player.tileInFront;
    const px = inFront.tileX * this.tileSize + this.tileSize / 2;
    const py = inFront.tileY * this.tileSize + this.tileSize / 2;
    const direction: 'horizontal' | 'vertical' = (this.player.direction === 'left' || this.player.direction === 'right')
      ? 'horizontal'
      : 'vertical';
    this.effectPlayer.playAttackSlash(px, py, direction);
    void hit;
  }

  private tryInteract(): void {
    if (!this.worldItem || !this.worldItem.isAlive) {
      return;
    }
    const distance = this.tileDistance(this.player.position, this.worldItem.position);
    if (distance > 1) {
      this.hud.showMessage('Too far', 600);
      return;
    }
    this.collectWorldItem();
  }

  private checkPickupOnStep(): void {
    if (!this.worldItem || !this.worldItem.isAlive) {
      return;
    }
    if (this.player.position.tileX === this.worldItem.position.tileX
      && this.player.position.tileY === this.worldItem.position.tileY) {
      this.collectWorldItem();
    }
  }

  private collectWorldItem(): void {
    if (!this.worldItem) {
      return;
    }
    const item = this.worldItem;
    const result = this.inventory.add(item.itemId, item.itemName, item.quantity, 100);
    if (result.added > 0) {
      this.hud.showMessage(`Picked up ${item.itemName} ×${result.added}`, 1500);
    }
    if (result.remaining > 0) {
      this.hud.showMessage(`Inventory full — ${result.remaining} left behind`, 1500);
    }
    item.isAlive = false;
    item.destroy();
    this.worldItem = null;
    this.refreshValidator();
  }

  private tileDistance(a: { tileX: number; tileY: number }, b: { tileX: number; tileY: number }): number {
    return Math.abs(a.tileX - b.tileX) + Math.abs(a.tileY - b.tileY);
  }
}

export const _INTERNAL_KEYMAP = KEY_TO_DIRECTION;

function colorForWorldTile(tile: WorldTileId): number {
  switch (tile) {
    case WorldTileIds.grass:
      return GeometricPalette.ground;
    case WorldTileIds.grassAlt:
      return GeometricPalette.groundAlt;
    case WorldTileIds.path:
    case WorldTileIds.pathAlt:
    case WorldTileIds.pathBorder:
      return GeometricPalette.path;
    case WorldTileIds.grassEdge:
      return GeometricPalette.edge;
    case WorldTileIds.treeTop:
    case WorldTileIds.bush:
    case WorldTileIds.water:
      return GeometricPalette.obstacle;
  }
}
