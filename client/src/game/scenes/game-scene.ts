import Phaser from 'phaser';
import type { ConnectionManager } from '../../networking/connection-manager';
import type {
  BankSlotInfo,
  BankSnapshotEvent,
  BankUpdatedEvent,
  CharacterSummary,
  ChatMessageEvent,
  ChatRejectedEvent,
  CorpseCreatedEvent,
  CorpseInfo,
  CorpseRemovedEvent,
  CreatureDamagedEvent,
  CreatureDiedEvent,
  CreatureInfo,
  CreatureLeftEvent,
  CreatureMovedEvent,
  DeathPenaltyEvent,
  DialogueResponseEvent,
  Direction,
  DoorInfo,
  DoorUnlockedEvent,
  ExperienceGainedEvent,
  GroundItemCreatedEvent,
  GroundItemRemovedEvent,
  HealthChangedEvent,
  InventorySnapshot,
  InventoryUpdatedEvent,
  ItemStackInfo,
  ItemPickedUpEvent,
  LevelUpEvent,
  NpcEnteredEvent,
  NpcLeftEvent,
  OtherPlayerMovedEvent,
  PlayerDamagedEvent,
  PlayerEnteredEvent,
  PlayerInfo,
  PlayerHealthChangedEvent,
  PlayerLeftEvent,
  PlayerMovedEvent,
  PurchaseResultEvent,
  QuestAcceptedEvent,
  QuestCompletedEvent,
  QuestInfo,
  QuestLogSnapshot,
  QuestProgressEvent,
  QuestRejectedEvent,
  ShopClosedEvent,
  ShopItemInfoContract,
  ShopOpenedEvent,
  ShopRejectedEvent,
  SkillInfo,
  SkillProgressEvent,
  WorldSnapshot,
} from '../../networking/contracts';
import { adjacentId, closestHit } from '../entities/picking';
import { DIRECTION_DELTAS, type DirectionName } from '../movement/Direction';
import { backpackSlots, bindBankTransfer } from '../../ui/inventory-slots';
import { MinimapRenderer } from '../../rendering/minimap';
import { resolveChatInputKey } from '../../input/chat-input';
import { resolveCombatInputKey } from '../../input/combat-input';
import { resolveNpcInputKey } from '../../input/npc-input';
import { PlayerEntity } from '../entities/player';
import { CreatureEntity } from '../entities/creature';
import { CorpseEntity } from '../entities/corpse';
import { NpcEntity } from '../entities/npc';
import { GroundItemEntity } from '../entities/ground-item';
import { createFloatingDamage } from '../effects/floating-damage';
import { PredictedTileMovement } from '../movement/predicted-tile-movement';
import { renderGeometricTileLayer, SOLID_MAP_TILE_IDS } from '../rendering/geometric-map';

const TILE_SIZE = 32;
const MOVE_COOLDOWN_MS = 200;
const MOVE_STEP_MS = 200;
const ATTACK_COOLDOWN_MS = 600;
const SKILL_SLOTS = [
  ['Sword', '⚔'],
  ['Axe', '🪓'],
  ['Club', '🏏'],
  ['Distance', '🏹'],
  ['Shielding', '🛡'],
] as const;

const LOCAL_DIRECTION: Record<Direction, DirectionName> = {
  North: 'up',
  South: 'down',
  East: 'right',
  West: 'left',
};

export class GameScene extends Phaser.Scene {
  private connection!: ConnectionManager;
  private player: PlayerEntity | null = null;
  private otherPlayers: Map<string, PlayerEntity> = new Map();
  private creatures: Map<string, CreatureEntity> = new Map();
  private entered = false;
  private shouldReenter = false;
  private movePending = false;
  private movementPrediction: PredictedTileMovement | null = null;
  private lastMoveTime = 0;
  private attackPending = false;
  private lastAttackTime = 0;
  private promptText: Phaser.GameObjects.Text | null = null;
  private debugText: Phaser.GameObjects.Text | null = null;
  private wasd!: Record<string, Phaser.Input.Keyboard.Key>;
  private arrows!: Phaser.Types.Input.Keyboard.CursorKeys;
  private currentTileX = 0;
  private currentTileY = 0;
  private selfPlayerId = '';
  private chatActive = false;
  private health = 100;
  private maxHealth = 100;
  private experience = 0;
  private level = 1;
  private readonly skills = new Map<string, SkillInfo>();
  private selectedCreatureId: string | null = null;
  private corpses: Map<string, CorpseEntity> = new Map();
  private groundItems: Map<string, GroundItemEntity> = new Map();
  private bankVisible = false;
  private bankSlots: BankSlotInfo[] = [];
  private bankWalletCopper = 0;
  private inventoryVisible = false;
  private openCorpseId: string | null = null;
  private currentInventory: InventorySnapshot | null = null;
  private npcs: Map<string, NpcEntity> = new Map();
  private activeNpcId: string | null = null;
  private questLog: QuestInfo[] = [];
  private questAvailable: QuestInfo[] = [];
  private questNearNpcId: string | null = null;
  private questLogVisible = false;
  private activeQuestTab: 'active' | 'available' = 'active';
  private skillsVisible = false;
  private levelUpBanner: Phaser.GameObjects.Text | null = null;
  private doorVisuals: Map<string, Phaser.GameObjects.Container> = new Map();
  private minimapRenderer: MinimapRenderer | null = null;
  private minimapDirty = false;
  private battleListDirty = false;
  private doorInfoById: Map<string, { x: number; y: number; unlocked: boolean }> = new Map();

  constructor() {
    super({ key: 'GameScene' });
  }

  public create(): void {
    const map = this.make.tilemap({ key: 'harbor-village' });
    renderGeometricTileLayer(this, map, 'Ground');

    this.cameras.main.setBounds(0, 0, map.widthInPixels, map.heightInPixels);

    this.wasd = this.input.keyboard!.addKeys('W,A,S,D') as Record<string, Phaser.Input.Keyboard.Key>;
    this.arrows = this.input.keyboard!.createCursorKeys();

    this.input.keyboard!.on('keydown-ENTER', () => {
      if (!this.entered) {
        void this.enterWorld();
      } else {
        this.toggleChatInput();
      }
    });

    this.input.keyboard!.on('keydown-ESCAPE', () => {
      if (this.chatActive) {
        this.deactivateChat();
      } else if (this.selectedCreatureId) {
        this.selectTarget(null);
      }
    });

    this.input.keyboard!.on('keydown', (event: KeyboardEvent) => {
      if (!this.entered || this.chatActive) {
        return;
      }

      if (event.key === 'i' || event.key === 'I') {
        event.preventDefault();
        this.toggleInventory();
        return;
      }

      if (event.key === 'q' || event.key === 'Q') {
        event.preventDefault();
        this.toggleQuestLog();
        return;
      }

      if (event.key === 'k' || event.key === 'K') {
        event.preventDefault();
        this.toggleSkillsPanel();
        return;
      }

      if (event.key === 'o' || event.key === 'O') {
        event.preventDefault();
        this.openNearestCorpse();
        return;
      }

      if (event.key === 'g' || event.key === 'G') {
        event.preventDefault();
        this.pickUpNearestGroundItem();
        return;
      }

      if (event.key === 'b' || event.key === 'B') {
        event.preventDefault();
        void this.openBank();
        return;
      }

      const npcAction = resolveNpcInputKey(event.key);
      if (npcAction === 'interact') {
        event.preventDefault();
        this.interactWithNearestNpc();
        return;
      }

      const action = resolveCombatInputKey(event.key, this.creatures.size > 0);
      if (action === 'cycle-target') {
        event.preventDefault();
        this.cycleTarget();
      } else if (action === 'attack') {
        event.preventDefault();
        if (this.selectedCreatureId) {
          this.tryAttack(this.selectedCreatureId);
        }
      }
    });

    this.promptText = this.add.text(
      this.cameras.main.width / 2,
      this.cameras.main.height / 2,
      'Press ENTER to enter the world',
      {
        fontFamily: 'monospace',
        fontSize: '20px',
        color: '#c9d1d9',
        backgroundColor: '#161b22',
        padding: { x: 16, y: 8 },
      },
    ).setOrigin(0.5).setScrollFactor(0).setDepth(100);

    this.debugText = this.add.text(8, 8, '', {
      fontFamily: 'monospace',
      fontSize: '14px',
      color: '#8b949e',
    }).setScrollFactor(0).setDepth(100);

    this.connection = this.game.registry.get('connectionManager') as ConnectionManager;
    this.connection.setGameEvents({
      onPlayerMoved: (event) => this.handlePlayerMoved(event),
      onMoveRejected: () => this.handleMoveRejected(),
      onPlayerEntered: (event) => this.handlePlayerEntered(event),
      onPlayerLeft: (event) => this.handlePlayerLeft(event),
      onOtherPlayerMoved: (event) => this.handleOtherPlayerMoved(event),
      onChatMessage: (event) => this.handleChatMessage(event),
      onChatRejected: (event) => this.handleChatRejected(event),
      onCreatureMoved: (event) => this.handleCreatureMoved(event),
      onCreatureEntered: (event) => this.spawnCreature(event),
      onCreatureLeft: (event) => this.handleCreatureLeft(event),
      onCreatureDamaged: (event) => this.handleCreatureDamaged(event),
      onCreatureDied: (event) => this.handleCreatureDied(event),
      onCreatureRespawned: (event) => this.spawnCreature(event),
      onPlayerHealthChanged: (event) => this.handlePlayerHealthChanged(event),
      onPlayerDamaged: (event) => this.handlePlayerDamaged(event),
      onPlayerDefeated: () => this.handlePlayerDefeated(),
      onExperienceGained: (event) => this.handleExperienceGained(event),
      onAttackRejected: (event) => {
        this.attackPending = false;
        this.addSystemMessage(`Attack rejected: ${event.reason}`);
      },
      onCorpseCreated: (event) => this.handleCorpseCreated(event),
      onCorpseRemoved: (event) => this.handleCorpseRemoved(event),
      onItemPickedUp: (event) => this.handleItemPickedUp(event),
      onInventoryUpdated: (event) => this.handleInventoryUpdated(event),
      onInventoryRejected: (event) => {
        this.addSystemMessage(`Inventory: ${event.reason}`);
      },
      onGroundItemCreated: (event) => this.handleGroundItemCreated(event),
      onGroundItemRemoved: (event) => this.handleGroundItemRemoved(event),
      onGroundItemRejected: (event) => {
        this.addSystemMessage(`Ground item: ${event.reason}`);
      },
      onBankSnapshot: (event) => this.handleBankSnapshot(event),
      onBankUpdated: (event) => this.handleBankUpdated(event),
      onBankRejected: (event) => {
        this.addSystemMessage(`Bank: ${event.reason}`);
      },
      onNpcEntered: (event) => this.handleNpcEntered(event),
      onNpcLeft: (event) => this.handleNpcLeft(event),
      onDialogueResponse: (event) => this.handleDialogueResponse(event),
      onShopOpened: (event) => this.handleShopOpened(event),
      onShopClosed: (event) => this.handleShopClosed(event),
      onPurchaseResult: (event) => this.handlePurchaseResult(event),
      onShopRejected: (event) => this.handleShopRejected(event),
      onHealthChanged: (event) => this.handleHealthChanged(event),
      onQuestAccepted: (event) => this.handleQuestAccepted(event),
      onQuestProgress: (event) => this.handleQuestProgress(event),
      onQuestCompleted: (event) => this.handleQuestCompleted(event),
      onQuestLogSnapshot: (event) => this.handleQuestLogSnapshot(event),
      onQuestRejected: (event) => this.handleQuestRejected(event),
      onDoorUnlocked: (event) => this.handleDoorUnlocked(event),
      onSkillProgress: (event) => this.handleSkillProgress(event),
      onLevelUp: (event) => this.handleLevelUp(event),
      onDeathPenalty: (event) => this.handleDeathPenalty(event),
      onReconnected: () => this.resetForReconnect(),
      onDisconnected: () => this.resetForReconnect(),
    });

    this.setupChatInput();
    this.setupEquipmentSlots();
    this.setupNpcPanel();
    this.setupCloseButtons();
    this.setupFloatingActions();
    this.setupQuestTabs();
    this.setupTutorialBanner();
    this.setupPointerInteractions();
    this.setupMinimap(map);
    this.renderSkillBar();

    void this.connection.getQuestLogAsync()
      .then((snapshot) => this.handleQuestLogSnapshot(snapshot))
      .catch((err) => console.warn('Failed to fetch quest log:', err));
  }

  public override update(time: number): void {
    // Coalesce bursts of movement messages into one redraw per frame.
    if (this.minimapDirty) {
      this.minimapDirty = false;
      this.minimapRenderer?.draw({
        player: this.player ? { x: this.currentTileX, y: this.currentTileY } : null,
        npcs: this.npcs.values(),
        creatures: this.creatures.values(),
        doors: this.doorInfoById.values(),
      });
    }

    if (this.battleListDirty) {
      this.battleListDirty = false;
      this.updateBattleList();
    }

    if (this.shouldReenter && this.connection?.hubState === 'Connected') {
      this.shouldReenter = false;
      void this.enterWorld();
      return;
    }

    if (!this.entered || this.movePending || this.player === null || this.chatActive) {
      return;
    }

    const direction = this.getHeldDirection();

    if (direction === null) {
      if (this.player.isMoving) {
        this.player.setMoving(false);
      }
      return;
    }

    const facing = LOCAL_DIRECTION[direction];
    this.player.setDirection(facing);
    if (time - this.lastMoveTime < MOVE_COOLDOWN_MS) {
      return;
    }

    const { dx, dy } = DIRECTION_DELTAS[facing];
    const target = { x: this.currentTileX + dx, y: this.currentTileY + dy };
    if (!this.movementPrediction?.begin(target)) {
      return;
    }

    this.player.setMoving(true);
    this.player.animateToTile(target.x, target.y, TILE_SIZE, MOVE_STEP_MS);
    this.movePending = true;
    this.lastMoveTime = time;
    void this.connection.moveRequestedAsync(direction).catch(() => this.handleMoveRejected());
  }

  public get enteredState(): boolean {
    return this.entered;
  }

  public get currentTilePos(): { x: number; y: number } {
    return { x: this.currentTileX, y: this.currentTileY };
  }

  public get otherPlayerCount(): number {
    return this.otherPlayers.size;
  }

  public get otherPlayerIds(): string[] {
    return Array.from(this.otherPlayers.keys());
  }

  public get creatureCount(): number {
    return this.creatures.size;
  }

  public get selectedCreature(): string | null {
    return this.selectedCreatureId;
  }

  public get playerHealth(): number {
    return this.health;
  }

  public get playerExperience(): number {
    return this.experience;
  }

  private getHeldDirection(): Direction | null {
    if (this.wasd.W.isDown || this.arrows.up.isDown) return 'North';
    if (this.wasd.S.isDown || this.arrows.down.isDown) return 'South';
    if (this.wasd.D.isDown || this.arrows.right.isDown) return 'East';
    if (this.wasd.A.isDown || this.arrows.left.isDown) return 'West';
    return null;
  }

  private resetForReconnect(): void {
    if (this.entered) {
      this.shouldReenter = true;
    }
    this.entered = false;
    this.movePending = false;
    this.attackPending = false;
    this.deactivateChat();
    this.clearAllEntities();
  }

  private clearAllEntities(): void {
    this.player?.destroy();
    this.player = null;
    this.otherPlayers.forEach((p) => p.destroy());
    this.otherPlayers.clear();
    this.creatures.forEach((c) => c.destroy());
    this.creatures.clear();
    this.battleListDirty = true;
    this.corpses.forEach((c) => c.destroy());
    this.corpses.clear();
    this.npcs.forEach((n) => n.destroy());
    this.npcs.clear();
    this.groundItems.forEach((g) => g.destroy());
    this.groundItems.clear();
    this.doorVisuals.forEach((d) => d.destroy());
    this.doorVisuals.clear();
    this.doorInfoById.clear();
    this.minimapDirty = true;
    this.selectedCreatureId = null;
    this.closeCorpsePanel();
    this.inventoryVisible = false;
    this.activeNpcId = null;
    this.questLog = [];
    this.questLogVisible = false;
    this.skills.clear();
    this.skillsVisible = false;
    this.hideDialoguePanel();
    this.hideShopPanel();
    const invPanel = document.getElementById('inventory-panel');
    if (invPanel) {
      invPanel.style.display = 'none';
    }
    const questPanel = document.getElementById('quest-log-panel');
    if (questPanel) {
      questPanel.style.display = 'none';
    }
    const skillsPanel = document.getElementById('skills-panel');
    if (skillsPanel) {
      skillsPanel.style.display = 'none';
    }
    if (this.levelUpBanner) {
      this.levelUpBanner.destroy();
      this.levelUpBanner = null;
    }
    const tutorial = document.getElementById('tutorial-banner');
    if (tutorial) {
      tutorial.style.display = 'none';
    }
  }

  private async enterWorld(): Promise<void> {
    if (this.entered) {
      return;
    }

    if (this.connection.hubState !== 'Connected') {
      this.promptText?.setText('Not connected. Waiting for server...');
      return;
    }

    const character = this.game.registry.get('character') as CharacterSummary | undefined;
    if (!character) {
      this.promptText?.setText('No character selected.');
      return;
    }

    try {
      const snapshot: WorldSnapshot = await this.connection.enterWorldAsync(character.id);
      this.selfPlayerId = snapshot.self.playerId;
      this.currentTileX = snapshot.self.x;
      this.currentTileY = snapshot.self.y;
      this.health = snapshot.health;
      this.maxHealth = snapshot.maxHealth;
      this.experience = snapshot.experience;
      this.level = snapshot.level;
      this.clearAllEntities();
      for (const skill of snapshot.skills ?? []) {
        this.skills.set(skill.skillType, skill);
      }
      this.renderSkillBar();

      this.player = new PlayerEntity(this, snapshot.self.x, snapshot.self.y, TILE_SIZE, snapshot.self.displayName);
      this.movementPrediction = new PredictedTileMovement({ x: snapshot.self.x, y: snapshot.self.y });
      this.cameras.main.startFollow(this.player.gameobject, true, 0.1, 0.1);

      for (const nearby of snapshot.nearbyPlayers) {
        this.spawnOtherPlayer(nearby);
      }

      for (const creature of snapshot.nearbyCreatures) {
        this.spawnCreature(creature);
      }

      for (const npc of snapshot.nearbyNpcs) {
        this.handleNpcEntered(npc);
      }

      for (const ground of snapshot.nearbyGroundItems ?? []) {
        this.handleGroundItemCreated(ground);
      }

      this.entered = true;
      this.promptText?.destroy();
      this.promptText = null;
      this.updateDebugText();
      this.updateStatsDisplay();
      this.spawnDoors(snapshot.doors ?? []);
      this.showTutorialBanner();
    } catch (error) {
      console.error('EnterWorld failed:', error);
      this.promptText?.setText('Failed to enter world. Press ENTER to retry.');
    }
  }

  private handlePlayerMoved(event: PlayerMovedEvent): void {
    this.movePending = false;

    if (!this.player) {
      return;
    }

    this.currentTileX = event.x;
    this.currentTileY = event.y;
    const reconciliation = this.movementPrediction?.confirm({ x: event.x, y: event.y });
    if (reconciliation?.kind === 'corrected' || reconciliation === undefined) {
      this.player.snapToTile(event.x, event.y, TILE_SIZE);
    }
    this.player.setMoving(false);
    this.updateDebugText();
    this.minimapDirty = true;
  }

  private handlePlayerEntered(event: PlayerEnteredEvent): void {
    if (event.playerId === this.selfPlayerId) {
      return;
    }
    this.spawnOtherPlayer(event);
  }

  private handlePlayerLeft(event: PlayerLeftEvent): void {
    const entity = this.otherPlayers.get(event.playerId);
    if (entity) {
      entity.destroy();
      this.otherPlayers.delete(event.playerId);
    }
  }

  private handleOtherPlayerMoved(event: OtherPlayerMovedEvent): void {
    const entity = this.otherPlayers.get(event.playerId);
    if (entity) {
      entity.animateToTile(event.x, event.y, TILE_SIZE, MOVE_STEP_MS);
    }
  }

  private handleMoveRejected(): void {
    this.movePending = false;
    const position = this.movementPrediction?.reject();
    if (position && this.player) {
      this.player.snapToTile(position.x, position.y, TILE_SIZE);
      this.player.setMoving(false);
    }
  }

  private spawnOtherPlayer(info: PlayerInfo): void {
    if (this.otherPlayers.has(info.playerId)) {
      return;
    }

    const entity = new PlayerEntity(this, info.x, info.y, TILE_SIZE, info.displayName);
    this.otherPlayers.set(info.playerId, entity);
  }

  private spawnCreature(info: CreatureInfo): void {
    if (this.creatures.has(info.creatureId)) {
      return;
    }

    const entity = new CreatureEntity(
      this,
      info.creatureId,
      info.name,
      info.x,
      info.y,
      TILE_SIZE,
      info.health,
      info.maxHealth,
    );
    this.creatures.set(info.creatureId, entity);
    this.battleListDirty = true;
    this.minimapDirty = true;
    if (this.entered) this.updateDebugText();
  }

  private handleCreatureMoved(event: CreatureMovedEvent): void {
    const entity = this.creatures.get(event.creatureId);
    if (entity) {
      entity.moveToTile(event.x, event.y, TILE_SIZE);
      this.minimapDirty = true;
    }
  }

  private handleCreatureLeft(event: CreatureLeftEvent): void {
    const entity = this.creatures.get(event.creatureId);
    if (entity) {
      if (this.selectedCreatureId === event.creatureId) {
        this.selectedCreatureId = null;
      }
      entity.destroy();
      this.creatures.delete(event.creatureId);
      this.battleListDirty = true;
      this.minimapDirty = true;
      this.updateDebugText();
    }
  }

  private handleCreatureDamaged(event: CreatureDamagedEvent): void {
    const entity = this.creatures.get(event.creatureId);
    if (entity) {
      entity.setHealth(event.remainingHealth);
      createFloatingDamage(this, entity.pixelX, entity.pixelY, event.damage);
    }
  }

  private handleCreatureDied(event: CreatureDiedEvent): void {
    const entity = this.creatures.get(event.creatureId);
    if (entity) {
      createFloatingDamage(this, entity.pixelX, entity.pixelY, 0, '#f85149');
      this.handleCreatureLeft(event);
    }
  }

  private handlePlayerHealthChanged(event: PlayerHealthChangedEvent): void {
    this.health = event.health;
    this.maxHealth = event.maxHealth;
    this.updateStatsDisplay();
  }

  private handlePlayerDamaged(event: PlayerDamagedEvent): void {
    this.health = event.remainingHealth;
    if (this.player) {
      createFloatingDamage(this, this.player.gameobject.x, this.player.gameobject.y, event.damage, '#f85149');
    }
    this.updateStatsDisplay();
  }

  private handlePlayerDefeated(): void {
    this.addSystemMessage('You have been defeated! Respawning at Harbor Village...');
    this.attackPending = false;
    this.selectTarget(null);
  }

  private handleExperienceGained(event: ExperienceGainedEvent): void {
    this.experience = event.totalExperience;
    this.level = event.level;
    if (event.experienceGained > 0)
    {
      this.addSystemMessage(`Gained ${event.experienceGained} XP! (Total: ${event.totalExperience})`);
    }
    this.updateStatsDisplay();
  }

  private cycleTarget(): void {
    const creatureIds = Array.from(this.creatures.keys());
    if (creatureIds.length === 0) {
      return;
    }

    if (this.selectedCreatureId === null) {
      this.selectTarget(creatureIds[0]);
      return;
    }

    const currentIndex = creatureIds.indexOf(this.selectedCreatureId);
    const nextIndex = (currentIndex + 1) % creatureIds.length;
    this.selectTarget(creatureIds[nextIndex]);
  }

  private selectTarget(creatureId: string | null): void {
    if (this.selectedCreatureId === creatureId) return;
    if (this.selectedCreatureId) {
      this.creatures.get(this.selectedCreatureId)?.setHighlighted(false);
    }
    this.selectedCreatureId = creatureId;
    if (creatureId) {
      this.creatures.get(creatureId)?.setHighlighted(true);
    }
    this.battleListDirty = true;
  }

  private tryAttack(creatureId: string): void {
    const now = this.time.now;
    if (this.attackPending || now - this.lastAttackTime < ATTACK_COOLDOWN_MS) {
      return;
    }

    this.attackPending = true;
    this.lastAttackTime = now;
    void this.connection.attackRequestedAsync(creatureId).then(() => {
      this.attackPending = false;
    });
  }

  private updateDebugText(): void {
    if (this.debugText) {
      const area = GameScene.areaNameFor(this.currentTileX, this.currentTileY);
      this.debugText.setText(
        `Tile: (${this.currentTileX}, ${this.currentTileY}) · ${area} | Players: ${this.otherPlayers.size + 1} | Creatures: ${this.creatures.size}`,
      );
    }

    const areaEl = document.getElementById('player-area');
    if (areaEl) {
      areaEl.textContent = GameScene.areaNameFor(this.currentTileX, this.currentTileY);
    }
  }

  private static areaNameFor(x: number, y: number): string {
    if (x >= 17 && x <= 32 && y >= 1 && y <= 16) return 'Harbor Village';
    if (x >= 1 && x <= 14 && y >= 1 && y <= 10) return 'Northwood';
    if (x >= 35 && x <= 48 && y >= 1 && y <= 10) return 'Abandoned Mine';
    if (x >= 15 && x <= 34 && y >= 19 && y <= 25) return 'Greenfields';
    if (x >= 1 && x <= 14 && y >= 26 && y <= 38) return 'Old Cellars';
    if (x >= 35 && x <= 48 && y >= 26 && y <= 38) return 'Sunken Ruins';
    return 'Havenreach';
  }

  private updateStatsDisplay(): void {
    const healthEl = document.getElementById('player-health-value');
    if (healthEl) {
      healthEl.textContent = `${this.health}/${this.maxHealth}`;
    }

    const healthFill = document.getElementById('player-health-fill');
    if (healthFill) {
      const ratio = this.maxHealth > 0 ? Math.max(0, this.health / this.maxHealth) : 0;
      healthFill.style.width = `${ratio * 100}%`;

      if (ratio > 0.5) {
        healthFill.className = 'player-orb__bar-fill player-orb__bar-fill--green';
      } else if (ratio > 0.25) {
        healthFill.className = 'player-orb__bar-fill player-orb__bar-fill--yellow';
      } else {
        healthFill.className = 'player-orb__bar-fill player-orb__bar-fill--red';
      }
    }

    const xpEl = document.getElementById('player-xp-value');
    if (xpEl) {
      const xpForNext = this.experienceForLevel(this.level);
      xpEl.textContent = `${this.experience} / ${xpForNext}`;
    }

    const xpFill = document.getElementById('player-xp-fill');
    if (xpFill) {
      const xpForCurrent = this.experienceForLevel(this.level);
      const xpForPrev = this.experienceForLevel(Math.max(1, this.level - 1));
      const span = Math.max(1, xpForCurrent - xpForPrev);
      const ratio = this.level >= 8
        ? 1
        : Math.max(0, Math.min(1, (this.experience - xpForPrev) / span));
      xpFill.style.width = `${ratio * 100}%`;
    }

    const levelEl = document.getElementById('player-level');
    if (levelEl) {
      levelEl.textContent = `${this.level}`;
    }
  }

  private experienceForLevel(level: number): number {
    // Cumulative XP needed to be AT the start of `level`. Mirror of
    // server ExperienceTable.RequiredExperienceByLevel so the orb's XP bar
    // shows progress toward the next level. Index is the level itself; the
    // first two entries cover levels 1 and 2.
    const thresholds = [0, 0, 50, 170, 390, 750, 1290, 2070, 3170];
    const idx = Math.min(Math.max(0, level), thresholds.length - 1);
    return thresholds[idx];
  }

  private updateBattleList(): void {
    const battleList = document.getElementById('battle-list');
    if (!battleList) {
      return;
    }

    battleList.innerHTML = '';

    this.creatures.forEach((creature) => {
      const entry = document.createElement('div');
      entry.className = 'battle-list__entry';
      if (creature.creatureId === this.selectedCreatureId) {
        entry.classList.add('battle-list__entry--selected');
      }
      entry.textContent = creature.name;
      battleList.appendChild(entry);
    });
  }

  private handleCorpseCreated(event: CorpseCreatedEvent): void {
    if (this.corpses.has(event.corpseId)) {
      return;
    }

    const entity = new CorpseEntity(
      this,
      event.corpseId,
      event.creatureName,
      event.x,
      event.y,
      TILE_SIZE,
    );
    this.corpses.set(event.corpseId, entity);
  }

  private handleCorpseRemoved(event: CorpseRemovedEvent): void {
    const entity = this.corpses.get(event.corpseId);
    if (entity) {
      entity.destroy();
      this.corpses.delete(event.corpseId);
    }

    if (this.openCorpseId === event.corpseId) {
      this.closeCorpsePanel();
    }
  }

  private handleGroundItemCreated(event: GroundItemCreatedEvent): void {
    if (this.groundItems.has(event.groundItemId)) {
      return;
    }
    const entity = new GroundItemEntity(
      this,
      event.groundItemId,
      event.itemName,
      event.quantity,
      event.x,
      event.y,
      TILE_SIZE,
    );
    this.groundItems.set(event.groundItemId, entity);
  }

  private handleGroundItemRemoved(event: GroundItemRemovedEvent): void {
    const entity = this.groundItems.get(event.groundItemId);
    if (entity) {
      entity.destroy();
      this.groundItems.delete(event.groundItemId);
    }
  }

  private handleBankSnapshot(event: BankSnapshotEvent): void {
    this.bankSlots = event.slots;
    this.bankWalletCopper = event.walletCopperValue;
    this.bankVisible = true;
    this.renderBankPanel();
  }

  private handleBankUpdated(event: BankUpdatedEvent): void {
    this.bankSlots = event.slots;
    this.bankWalletCopper = event.walletCopperValue;
    this.updateWalletWidget();
    if (this.bankVisible) {
      this.renderBankPanel();
    }
  }

  private updateWalletWidget(): void {
    const el = document.getElementById('wallet-value');
    if (el) {
      el.textContent = this.formatCopper(this.bankWalletCopper);
    }
  }

  private recomputeWalletFromInventory(): void {
    if (!this.currentInventory) return;
    let total = 0;
    for (const item of this.currentInventory.backpackItems) {
      const unit = this.coinUnit(item.itemId);
      if (unit > 0) total += unit * item.quantity;
    }
    this.bankWalletCopper = total;
    this.updateWalletWidget();
  }

  private coinUnit(itemId: string): number {
    if (itemId === 'platinum-coin') return 1_000_000;
    if (itemId === 'gold-coin') return 10_000;
    if (itemId === 'silver-coin') return 100;
    if (itemId === 'copper-coin') return 1;
    return 0;
  }

  private formatCopper(amount: number): string {
    const platinum = Math.floor(amount / 1_000_000);
    let remainder = amount % 1_000_000;
    const gold = Math.floor(remainder / 10_000);
    remainder %= 10_000;
    const silver = Math.floor(remainder / 100);
    const copper = remainder % 100;
    const parts: string[] = [];
    if (platinum > 0) parts.push(`${platinum}p`);
    if (gold > 0) parts.push(`${gold}g`);
    if (silver > 0) parts.push(`${silver}s`);
    if (copper > 0 || parts.length === 0) parts.push(`${copper}c`);
    return parts.join(' ');
  }

  private createBankSlot(item?: BankSlotInfo | ItemStackInfo): HTMLElement {
    const slot = document.createElement('div');
    slot.className = 'bank-slot';
    if (!item) {
      slot.classList.add('bank-slot--empty');
      slot.textContent = '—';
      return slot;
    }
    if (this.coinUnit(item.itemId) > 0) slot.classList.add('bank-slot--coin');
    const name = document.createElement('div');
    name.textContent = 'itemName' in item ? item.itemName : item.itemId.replace('-coin', '');
    const quantity = document.createElement('div');
    quantity.className = 'bank-slot__qty';
    quantity.textContent = `×${item.quantity}`;
    slot.append(name, quantity);
    return slot;
  }

  private renderBankPanel(): void {
    const panel = document.getElementById('bank-panel');
    if (!panel) return;
    panel.style.display = this.bankVisible ? 'flex' : 'none';

    const walletEl = document.getElementById('bank-wallet');
    if (walletEl) {
      walletEl.textContent = this.formatCopper(this.bankWalletCopper);
    }
    this.updateWalletWidget();

    const backpackEl = document.getElementById('bank-backpack');
    const vaultEl = document.getElementById('bank-vault');
    if (backpackEl) backpackEl.innerHTML = '';
    if (vaultEl) vaultEl.innerHTML = '';

    if (backpackEl && this.currentInventory) {
      for (const item of backpackSlots(this.currentInventory)) {
        const slot = this.createBankSlot(item);
        if (item) {
          slot.title = `Click to deposit 1 ${item.itemName}`;
          slot.addEventListener('click', () => {
            void this.connection.depositItemToBankAsync(item.slotIndex, 1);
          });
        }
        backpackEl.appendChild(slot);
      }
    }

    if (vaultEl) {
      for (const info of this.bankSlots) {
        const slot = this.createBankSlot(info);
        slot.title = 'Click to withdraw 1';
        slot.addEventListener('click', () => {
          void this.connection.withdrawItemFromBankAsync(info.slotIndex, 1);
        });
        bindBankTransfer(slot, { kind: 'bank', slotIndex: info.slotIndex }, this.connection);
        vaultEl.appendChild(slot);
      }
    }
  }

  private closeBankPanel(): void {
    this.bankVisible = false;
    const panel = document.getElementById('bank-panel');
    if (panel) panel.style.display = 'none';
    void this.connection.endNpcConversationAsync(this.activeNpcId ?? '');
  }

  private async openBank(): Promise<void> {
    const snapshot = await this.connection.openBankAsync();
    if (snapshot) {
      this.handleBankSnapshot(snapshot);
    }
  }

  private handleItemPickedUp(event: ItemPickedUpEvent): void {
    if (event.corpseEmptied) {
      this.handleCorpseRemoved(event);
    } else if (this.openCorpseId === event.corpseId) {
      this.refreshCorpsePanel();
    }

    this.addSystemMessage(`Picked up ${event.quantity}x ${event.itemName}`);
  }

  private handleInventoryUpdated(event: InventoryUpdatedEvent): void {
    this.currentInventory = event.inventory;
    if (this.inventoryVisible) {
      this.renderInventoryPanel();
    }
    if (this.bankVisible) {
      this.renderBankPanel();
    }
    this.recomputeWalletFromInventory();
  }

  private toggleInventory(): void {
    this.inventoryVisible = !this.inventoryVisible;
    const panel = document.getElementById('inventory-panel');
    if (panel) {
      panel.style.display = this.inventoryVisible ? 'flex' : 'none';
    }

    if (this.inventoryVisible && this.currentInventory === null) {
      void this.connection.getInventoryAsync().then((snapshot) => {
        this.currentInventory = snapshot;
        this.renderInventoryPanel();
      });
    } else if (this.inventoryVisible && this.currentInventory) {
      this.renderInventoryPanel();
    }
  }

  private renderInventoryPanel(): void {
    if (!this.currentInventory) {
      return;
    }

    const inv = this.currentInventory;

    const slotMap: Record<string, ItemStackInfo | null> = {
      Head: inv.head,
      Armor: inv.armor,
      Legs: inv.legs,
      Feet: inv.feet,
      MainHand: inv.mainHand,
      OffHand: inv.offHand,
      Backpack: inv.backpack,
    };

    for (const [slotName, item] of Object.entries(slotMap)) {
      const el = document.getElementById(`equip-${slotName}`);
      if (el) {
        if (item) {
          el.textContent = `${item.itemName}${item.quantity > 1 ? ` (${item.quantity})` : ''}`;
        } else {
          el.textContent = '';
        }
      }
    }

    const backpackEl = document.getElementById('inventory-backpack');
    if (backpackEl) {
      backpackEl.innerHTML = '';
      for (const item of backpackSlots(inv)) {
        const slot = document.createElement('div');
        slot.className = 'backpack-slot';

        if (item) {
          const nameEl = document.createElement('div');
          nameEl.className = 'backpack-slot__name';
          nameEl.textContent = item.itemName;
          slot.appendChild(nameEl);

          if (item.quantity > 1) {
            const qtyEl = document.createElement('div');
            qtyEl.className = 'backpack-slot__qty';
            qtyEl.textContent = `x${item.quantity}`;
            slot.appendChild(qtyEl);
          }

          slot.addEventListener('click', () => {
            if (item.equipmentSlot) {
              void this.connection.equipItemAsync(item.slotIndex);
            } else if (item.category === 'Consumable') {
              void this.connection.useItemAsync(item.slotIndex);
            }
          });

          bindBankTransfer(
            slot,
            { kind: 'backpack', slotIndex: item.slotIndex },
            this.connection,
            `${item.itemName} (${item.quantity})`,
          );

          slot.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const isDroppable = item.equipmentSlot !== null
              || item.category === 'Coin'
              || item.category === 'Consumable'
              || item.category === 'Weapon'
              || item.category === 'Shield'
              || item.category === 'Armor'
              || item.category === 'Helmet'
              || item.category === 'Legs'
              || item.category === 'Boots';
            if (isDroppable) {
              void this.connection.dropItemAsync(item.slotIndex, item.quantity);
            } else {
              this.addSystemMessage(`${item.itemName} cannot be dropped.`);
            }
          });
        } else {
          slot.classList.add('backpack-slot--empty');
          slot.textContent = '—';
        }

        backpackEl.appendChild(slot);
      }
    }

    const atkEl = document.getElementById('inventory-attack');
    if (atkEl) {
      atkEl.textContent = `ATK: ${inv.attack}`;
    }

    const defEl = document.getElementById('inventory-defense');
    if (defEl) {
      defEl.textContent = `DEF: ${inv.defense}`;
    }

    const weightEl = document.getElementById('inventory-weight');
    if (weightEl) {
      weightEl.textContent = `Carry: ${inv.currentCarryWeight}/${inv.maxCarryWeight}`;
    }
  }

  private openNearestCorpse(): void {
    if (this.corpses.size === 0) {
      this.addSystemMessage('No corpses nearby.');
      return;
    }

    const nearestId = adjacentId(this.corpses, this.currentTileX, this.currentTileY);
    if (nearestId === null) {
      this.addSystemMessage('No corpse adjacent. Move next to a corpse.');
      return;
    }

    this.openCorpse(nearestId);
  }

  private pickUpNearestGroundItem(): void {
    if (this.groundItems.size === 0) {
      this.addSystemMessage('No items on the ground nearby.');
      return;
    }

    const nearestId = adjacentId(this.groundItems, this.currentTileX, this.currentTileY);
    if (nearestId === null) {
      this.addSystemMessage('No item adjacent. Move next to it.');
      return;
    }

    void this.connection.pickUpGroundItemAsync(nearestId);
  }

  private async openCorpse(corpseId: string): Promise<void> {
    try {
      const corpseInfo = await this.connection.openCorpseAsync(corpseId);
      if (corpseInfo) {
        this.openCorpseId = corpseId;
        this.renderCorpsePanel(corpseInfo);
      }
    } catch (error) {
      console.error('OpenCorpse failed:', error);
    }
  }

  private renderCorpsePanel(corpseInfo: CorpseInfo): void {
    const panel = document.getElementById('corpse-panel');
    if (panel) {
      panel.style.display = 'flex';
    }

    const titleEl = document.getElementById('corpse-panel-title');
    if (titleEl) {
      titleEl.textContent = `${corpseInfo.creatureName} Corpse`;
    }

    const itemsEl = document.getElementById('corpse-items');
    if (!itemsEl) {
      return;
    }

    itemsEl.innerHTML = '';

    if (corpseInfo.items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'corpse-panel__hint';
      empty.textContent = 'Corpse is empty';
      itemsEl.appendChild(empty);
      return;
    }

    for (const item of corpseInfo.items) {
      const entry = document.createElement('div');
      entry.className = 'corpse-item';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'corpse-item__name';
      nameSpan.textContent = item.itemName;

      const qtySpan = document.createElement('span');
      qtySpan.className = 'corpse-item__qty';
      qtySpan.textContent = `x${item.quantity}`;

      entry.appendChild(nameSpan);
      entry.appendChild(qtySpan);

      entry.addEventListener('click', () => {
        void this.connection.pickUpItemAsync(corpseInfo.corpseId, item.slotIndex);
      });

      itemsEl.appendChild(entry);
    }
  }

  private closeCorpsePanel(): void {
    const panel = document.getElementById('corpse-panel');
    if (panel) {
      panel.style.display = 'none';
    }
    this.openCorpseId = null;
  }

  private async refreshCorpsePanel(): Promise<void> {
    if (!this.openCorpseId) {
      return;
    }

    try {
      const corpseInfo = await this.connection.openCorpseAsync(this.openCorpseId);
      if (corpseInfo) {
        this.renderCorpsePanel(corpseInfo);
      } else {
        this.closeCorpsePanel();
      }
    } catch {
      this.closeCorpsePanel();
    }
  }

  private setupChatInput(): void {
    const input = document.getElementById('chat-input') as HTMLInputElement | null;
    if (!input) {
      return;
    }

    input.addEventListener('focus', () => {
      this.chatActive = true;
    });

    input.addEventListener('blur', () => {
      this.chatActive = false;
    });

    input.addEventListener('keydown', (e: KeyboardEvent) => {
      e.stopPropagation();
      const action = resolveChatInputKey(e.key, input.value.trim().length > 0);
      if (action === 'send') {
        e.preventDefault();
        const text = input.value.trim();
        if (text.length > 0) {
          void this.connection.sendChatMessageAsync(text);
        }
        input.value = '';
        input.blur();
      } else if (action === 'cancel') {
        e.preventDefault();
        input.blur();
      }
    });
  }

  private setupEquipmentSlots(): void {
    const slots = document.querySelectorAll('.equipment-slot');
    slots.forEach((slot) => {
      const slotName = slot.getAttribute('data-slot');
      if (!slotName) {
        return;
      }
      slot.addEventListener('click', () => {
        void this.connection.unequipItemAsync(slotName);
      });
    });
  }

  private toggleChatInput(): void {
    const input = document.getElementById('chat-input') as HTMLInputElement | null;
    if (!input) {
      return;
    }

    if (this.chatActive) {
      this.deactivateChat();
    } else {
      input.focus();
      this.chatActive = true;
    }
  }

  private deactivateChat(): void {
    const input = document.getElementById('chat-input') as HTMLInputElement | null;
    if (input) {
      input.blur();
      input.value = '';
    }
    this.chatActive = false;
  }

  private handleChatMessage(event: ChatMessageEvent): void {
    const log = document.getElementById('chat-log');
    if (!log) {
      return;
    }

    const entry = document.createElement('div');
    entry.className = 'chat-log__entry';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'chat-log__name';
    nameSpan.style.color = event.colorHex;
    nameSpan.textContent = event.displayName + ':';

    const msgSpan = document.createElement('span');
    msgSpan.className = 'chat-log__message';
    msgSpan.textContent = event.message;

    entry.appendChild(nameSpan);
    entry.appendChild(msgSpan);
    log.appendChild(entry);
    log.scrollTop = log.scrollHeight;

    while (log.children.length > 50) {
      log.removeChild(log.firstChild!);
    }
  }

  private handleChatRejected(event: ChatRejectedEvent): void {
    this.addSystemMessage(event.reason);
  }

  private addSystemMessage(message: string): void {
    const log = document.getElementById('chat-log');
    if (!log) {
      return;
    }

    const entry = document.createElement('div');
    entry.className = 'chat-log__entry chat-log__entry--system';
    entry.textContent = `[System]: ${message}`;
    log.appendChild(entry);
    log.scrollTop = log.scrollHeight;

    while (log.children.length > 50) {
      log.removeChild(log.firstChild!);
    }
  }

  private handleNpcEntered(event: NpcEnteredEvent): void {
    if (this.npcs.has(event.npcId)) {
      return;
    }

    const entity = new NpcEntity(
      this,
      event.npcId,
      event.name,
      event.x,
      event.y,
      TILE_SIZE,
    );
    this.npcs.set(event.npcId, entity);
    this.minimapDirty = true;
  }

  private handleNpcLeft(event: NpcLeftEvent): void {
    const entity = this.npcs.get(event.npcId);
    if (entity) {
      entity.destroy();
      this.npcs.delete(event.npcId);
      this.minimapDirty = true;
    }
  }

  private handleDialogueResponse(event: DialogueResponseEvent): void {
    this.activeNpcId = event.npcId;
    this.renderDialoguePanel(event.line.npcName, event.line.text);
    this.showDialoguePanel();

    if (event.line.action === 'farewell') {
      this.activeNpcId = null;
      this.hideShopPanel();
    }
  }

  private handleShopOpened(event: ShopOpenedEvent): void {
    this.activeNpcId = event.npcId;
    this.renderShopPanel(event.items);
    this.showShopPanel();
  }

  private handleShopClosed(event: ShopClosedEvent): void {
    if (this.activeNpcId === event.npcId) {
      this.activeNpcId = null;
    }
    this.hideShopPanel();
  }

  private handlePurchaseResult(event: PurchaseResultEvent): void {
    this.addSystemMessage(event.message);
  }

  private handleShopRejected(event: ShopRejectedEvent): void {
    this.addSystemMessage(`${event.npcId ? 'NPC' : 'Shop'}: ${event.reason}`);
  }

  private handleHealthChanged(event: HealthChangedEvent): void {
    this.health = event.health;
    this.maxHealth = event.maxHealth;
    this.updateStatsDisplay();
    this.addSystemMessage(`${event.npcName} heals you for ${event.priceCharged} copper coins.`);
  }

  private handleQuestAccepted(event: QuestAcceptedEvent): void {
    this.addSystemMessage(`Quest accepted: ${event.name}.`);
    if (this.questLogVisible) {
      this.refreshQuestLog();
    }
  }

  private handleQuestProgress(_event: QuestProgressEvent): void {
    // Progress updates are silent; the next interaction with the quest giver
    // reflects the new state.
    if (this.questLogVisible) {
      this.refreshQuestLog();
    }
  }

  private handleQuestCompleted(event: QuestCompletedEvent): void {
    this.addSystemMessage(`Quest complete: ${event.name}. ${event.rewardSummary}`);
    if (this.questLogVisible) {
      this.refreshQuestLog();
    }
  }

  private handleQuestRejected(event: QuestRejectedEvent): void {
    this.addSystemMessage(`Quest: ${event.reason}`);
  }

  private handleDoorUnlocked(event: DoorUnlockedEvent): void {
    this.addSystemMessage(`A door unlocks at (${event.x}, ${event.y}).`);
    const visual = this.doorVisuals.get(event.doorId);
    if (visual) {
      visual.destroy();
      this.doorVisuals.delete(event.doorId);
    }
    const info = this.doorInfoById.get(event.doorId);
    if (info) {
      this.doorInfoById.set(event.doorId, { x: info.x, y: info.y, unlocked: true });
      this.minimapDirty = true;
    }
  }

  private spawnDoors(doors: DoorInfo[]): void {
    for (const door of doors) {
      this.doorInfoById.set(door.doorId, { x: door.x, y: door.y, unlocked: door.name === '' });
      if (door.name !== '') {
        this.spawnDoor(door);
      }
    }
    this.minimapDirty = true;
  }

  private spawnDoor(door: DoorInfo): void {
    const container = this.add.container(door.x * TILE_SIZE, door.y * TILE_SIZE);
    const rect = this.add.rectangle(
      TILE_SIZE / 2,
      TILE_SIZE / 2,
      TILE_SIZE,
      TILE_SIZE,
      0x6b3f1d,
      0.95,
    );
    rect.setStrokeStyle(2, 0x2a1607, 1);
    const label = this.add.text(
      TILE_SIZE / 2,
      TILE_SIZE / 2,
      this.shortDoorLabel(door.name),
      {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#f5deb3',
      },
    ).setOrigin(0.5);
    container.add([rect, label]);
    container.setDepth(5);
    this.doorVisuals.set(door.doorId, container);
  }

  private shortDoorLabel(name: string): string {
    if (!name) {
      return 'door';
    }
    return name
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/[_-]+/g, ' ')
      .toLowerCase();
  }

  private handleSkillProgress(event: SkillProgressEvent): void {
    const { skillType, progress, level } = event;
    this.skills.set(skillType, { skillType, progress, level });
    if (event.levelsGained > 0) {
      this.addSystemMessage(`${event.skillType} increased to level ${event.level}!`);
    }
    this.renderSkillBar();
    if (this.skillsVisible) {
      this.renderSkillsPanel();
    }
  }

  private renderSkillBar(): void {
    const bar = document.getElementById('skill-bar');
    if (!bar) {
      return;
    }

    bar.innerHTML = '';

    for (const [i, [skillType, symbol]] of SKILL_SLOTS.entries()) {
      const skill = this.skills.get(skillType);
      const slot = document.createElement('div');
      slot.className = 'skill-slot';
      slot.title = skillType;

      const icon = document.createElement('div');
      icon.className = 'skill-slot__icon';
      icon.textContent = symbol;
      slot.appendChild(icon);

      const level = document.createElement('div');
      level.className = 'skill-slot__level';
      level.textContent = skill ? `Lv ${skill.level}` : '—';
      slot.appendChild(level);

      const hotkey = document.createElement('div');
      hotkey.className = 'skill-slot__hotkey';
      hotkey.textContent = `${i + 1}`;
      slot.appendChild(hotkey);

      if (skill) {
        const progress = document.createElement('div');
        progress.className = 'skill-slot__progress';
        const fill = document.createElement('div');
        fill.className = 'skill-slot__progress-fill';
        fill.style.width = `${Math.max(0, Math.min(100, skill.progress))}%`;
        progress.appendChild(fill);
        slot.appendChild(progress);
      }

      bar.appendChild(slot);
    }
  }

  private handleLevelUp(event: LevelUpEvent): void {
    this.level = event.newLevel;
    this.maxHealth = event.maxHealth;
    this.health = event.health;
    this.updateStatsDisplay();
    this.showLevelUpBanner(`Level ${event.newLevel}!`);
    this.addSystemMessage(`You reached level ${event.newLevel}!`);
  }

  private handleDeathPenalty(event: DeathPenaltyEvent): void {
    this.level = event.level;
    this.experience = event.xpRemaining;
    this.updateStatsDisplay();
    this.addSystemMessage(event.summary);
  }

  private showLevelUpBanner(text: string): void {
    if (this.levelUpBanner) {
      this.levelUpBanner.destroy();
    }
    this.levelUpBanner = this.add.text(
      this.cameras.main.width / 2,
      80,
      text,
      {
        fontFamily: 'monospace',
        fontSize: '32px',
        color: '#f0b132',
        backgroundColor: 'rgba(22, 27, 34, 0.85)',
        padding: { x: 18, y: 8 },
      },
    )
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(200);

    this.tweens.add({
      targets: this.levelUpBanner,
      alpha: 0,
      duration: 600,
      delay: 1500,
      onComplete: () => {
        this.levelUpBanner?.destroy();
        this.levelUpBanner = null;
      },
    });
  }

  private toggleSkillsPanel(): void {
    this.skillsVisible = !this.skillsVisible;
    const panel = document.getElementById('skills-panel');
    if (panel) {
      panel.style.display = this.skillsVisible ? 'flex' : 'none';
    }
    if (this.skillsVisible) {
      this.renderSkillsPanel();
    }
  }

  private renderSkillsPanel(): void {
    const list = document.getElementById('skills-list');
    if (!list) {
      return;
    }
    list.innerHTML = '';

    if (this.skills.size === 0) {
      const empty = document.createElement('div');
      empty.className = 'skills-panel__hint';
      empty.textContent = 'No skills yet.';
      list.appendChild(empty);
      return;
    }

    for (const skill of this.skills.values()) {
      const row = document.createElement('div');
      row.className = 'skills-panel__row';
      const name = document.createElement('div');
      name.className = 'skills-panel__name';
      name.textContent = skill.skillType;
      const value = document.createElement('div');
      value.className = 'skills-panel__value';
      value.textContent = `Lv ${skill.level} · ${skill.progress}`;
      row.appendChild(name);
      row.appendChild(value);
      list.appendChild(row);
    }
  }

  private toggleQuestLog(): void {
    this.questLogVisible = !this.questLogVisible;
    const panel = document.getElementById('quest-log-panel');
    if (panel) {
      panel.style.display = this.questLogVisible ? 'flex' : 'none';
    }

    const button = document.getElementById('floating-quests');
    if (button) {
      button.classList.toggle('floating-action--active', this.questLogVisible);
    }

    if (this.questLogVisible) {
      this.refreshQuestLog();
    }
  }

  private refreshQuestLog(): void {
    // Pass the active NPC id (if any) so the server can include the
    // "Available" list for that NPC in the snapshot.
    const nearNpcId = this.activeNpcId ?? undefined;
    void this.connection.getQuestLogAsync(nearNpcId).then((snap) => this.handleQuestLogSnapshot(snap));
  }

  private handleQuestLogSnapshot(event: QuestLogSnapshot): void {
    this.questLog = event.active;
    this.questAvailable = event.available;
    this.questNearNpcId = event.nearNpcId;

    const activeCountEl = document.getElementById('quest-tab-active-count');
    if (activeCountEl) {
      activeCountEl.textContent = `${event.active.length}`;
    }
    const availableCountEl = document.getElementById('quest-tab-available-count');
    if (availableCountEl) {
      availableCountEl.textContent = `${event.available.length}`;
    }

    const hint = document.getElementById('quest-log-hint');
    if (hint) {
      if (event.nearNpcId) {
        const npc = this.npcs.get(event.nearNpcId);
        hint.textContent = npc ? `Near ${npc.name} · Q to toggle` : 'Q to toggle';
      } else {
        hint.textContent = 'Q to toggle';
      }
    }

    if (this.questLogVisible) {
      this.renderQuestLog();
    }
  }

  private selectQuestTab(tab: 'active' | 'available'): void {
    this.activeQuestTab = tab;
    const tabs = document.querySelectorAll<HTMLElement>('.quest-log-tab');
    tabs.forEach((el) => {
      const isActive = el.dataset.tab === tab;
      el.classList.toggle('quest-log-tab--active', isActive);
    });
    const activeContent = document.getElementById('quest-log-active');
    const availableContent = document.getElementById('quest-log-available');
    if (activeContent) {
      activeContent.classList.toggle('quest-log-tab-content--active', tab === 'active');
    }
    if (availableContent) {
      availableContent.classList.toggle('quest-log-tab-content--active', tab === 'available');
    }
  }

  private renderQuestLog(): void {
    const activeContent = document.getElementById('quest-log-active');
    const availableContent = document.getElementById('quest-log-available');
    if (!activeContent || !availableContent) {
      return;
    }

    activeContent.innerHTML = '';
    availableContent.innerHTML = '';

    if (this.questLog.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'quest-log-entry__empty';
      empty.textContent = 'No active quests.';
      activeContent.appendChild(empty);
    } else {
      for (const quest of this.questLog) {
        activeContent.appendChild(this.renderQuestEntry(quest, false));
      }
    }

    if (this.questAvailable.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'quest-log-entry__empty';
      empty.textContent = this.questNearNpcId
        ? 'No more work from this NPC.'
        : 'Walk up to an NPC to see what they offer.';
      availableContent.appendChild(empty);
    } else {
      for (const quest of this.questAvailable) {
        availableContent.appendChild(this.renderQuestEntry(quest, true));
      }
    }

    this.selectQuestTab(this.activeQuestTab);
  }

  private renderQuestEntry(quest: QuestInfo, available: boolean): HTMLElement {
    const entry = document.createElement('div');
    entry.className = 'quest-log-entry';
    if (available) {
      entry.classList.add('quest-log-entry--available');
    } else if (quest.state === 'Completed') {
      entry.classList.add('quest-log-entry--completed');
    }
    if (quest.locked) {
      entry.classList.add('quest-log-entry--locked');
    }

    const name = document.createElement('div');
    name.className = 'quest-log-entry__name';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = quest.name;
    name.appendChild(nameSpan);
    const idSpan = document.createElement('span');
    idSpan.className = 'quest-log-entry__id';
    idSpan.textContent = quest.questId;
    name.appendChild(idSpan);
    entry.appendChild(name);

    if (!available) {
      const state = document.createElement('div');
      state.className = 'quest-log-entry__state';
      state.textContent = `[${quest.state}]`;
      entry.appendChild(state);
    }

    const description = document.createElement('div');
    description.className = 'quest-log-entry__description';
    description.textContent = quest.description;
    entry.appendChild(description);

    if (quest.locked && quest.lockedReason) {
      const locked = document.createElement('div');
      locked.className = 'quest-log-entry__locked';
      locked.textContent = `🔒 ${quest.lockedReason}`;
      entry.appendChild(locked);
    }

    for (const obj of quest.objectives) {
      const objective = document.createElement('div');
      objective.className = 'quest-log-entry__objective';
      if (obj.completed) {
        objective.classList.add('quest-log-entry__objective--complete');
      }
      objective.textContent = `• ${obj.description}: ${obj.currentQuantity}/${obj.requiredQuantity}`;
      entry.appendChild(objective);
    }

    if (available) {
      const actions = document.createElement('div');
      actions.className = 'quest-log-entry__actions';
      const accept = document.createElement('button');
      accept.type = 'button';
      accept.className = 'quest-log-entry__accept';
      accept.textContent = quest.locked ? '🔒 Locked' : 'Accept';
      accept.disabled = quest.locked === true;
      if (!quest.locked) {
        accept.addEventListener('click', () => {
          void this.connection.acceptQuestAsync(quest.questId);
          this.selectQuestTab('active');
        });
      }
      actions.appendChild(accept);
      entry.appendChild(actions);
    }

    return entry;
  }

  private interactWithNearestNpc(): void {
    if (this.npcs.size === 0) {
      this.addSystemMessage('There is no one nearby to talk to.');
      return;
    }

    const nearestId = adjacentId(this.npcs, this.currentTileX, this.currentTileY);
    if (nearestId === null) {
      this.addSystemMessage('Move next to someone to talk.');
      return;
    }

    void this.connection.interactWithNpcAsync(nearestId);
  }

  private renderDialoguePanel(npcName: string, text: string): void {
    const titleEl = document.getElementById('npc-panel-title');
    if (titleEl) {
      titleEl.textContent = npcName;
    }

    const textEl = document.getElementById('npc-panel-text');
    if (textEl) {
      textEl.textContent = text;
    }
  }

  private showDialoguePanel(): void {
    const panel = document.getElementById('npc-panel');
    if (panel) {
      panel.style.display = 'flex';
    }
    const input = document.getElementById('npc-input') as HTMLInputElement | null;
    if (input) {
      input.value = '';
      input.focus();
    }
  }

  private hideDialoguePanel(): void {
    const panel = document.getElementById('npc-panel');
    if (panel) {
      panel.style.display = 'none';
    }
    const input = document.getElementById('npc-input') as HTMLInputElement | null;
    if (input) {
      input.blur();
    }
  }

  private renderShopPanel(items: ShopItemInfoContract[]): void {
    const list = document.getElementById('shop-items');
    if (!list) {
      return;
    }

    list.innerHTML = '';

    const titleEl = document.getElementById('shop-panel-title');
    if (titleEl && this.activeNpcId) {
      const npc = this.npcs.get(this.activeNpcId);
      titleEl.textContent = npc ? `${npc.name}'s Wares` : 'Wares';
    }

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'shop-panel__hint';
      empty.textContent = 'Nothing for sale right now.';
      list.appendChild(empty);
      return;
    }

    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'shop-item';

      const info = document.createElement('div');
      info.className = 'shop-item__info';

      const name = document.createElement('div');
      name.className = 'shop-item__name';
      name.textContent = item.itemName;
      info.appendChild(name);

      const meta = document.createElement('div');
      meta.className = 'shop-item__meta';
      meta.textContent = `${item.category}${item.equipmentSlot ? ' · ' + item.equipmentSlot : ''}`;
      info.appendChild(meta);

      const prices = document.createElement('div');
      prices.className = 'shop-item__prices';
      const buy = document.createElement('div');
      buy.textContent = `Buy ${item.buyPrice}c`;
      const sell = document.createElement('div');
      sell.textContent = `Sell ${item.sellPrice}c`;
      prices.appendChild(buy);
      prices.appendChild(sell);

      const actions = document.createElement('div');
      actions.className = 'shop-item__actions';

      const buyButton = document.createElement('button');
      buyButton.className = 'shop-button shop-button--buy';
      buyButton.textContent = 'Buy 1';
      buyButton.addEventListener('click', () => {
        if (this.activeNpcId) {
          void this.connection.buyFromNpcAsync(this.activeNpcId, item.itemId, 1);
        }
      });
      actions.appendChild(buyButton);

      if (item.sellPrice > 0) {
        const sellButton = document.createElement('button');
        sellButton.className = 'shop-button shop-button--sell';
        sellButton.textContent = 'Sell 1';
        sellButton.addEventListener('click', () => {
          if (this.activeNpcId) {
            void this.connection.sellToNpcAsync(this.activeNpcId, item.itemId, 1);
          }
        });
        actions.appendChild(sellButton);
      }

      row.appendChild(info);
      row.appendChild(prices);
      row.appendChild(actions);
      list.appendChild(row);
    }
  }

  private showShopPanel(): void {
    const panel = document.getElementById('shop-panel');
    if (panel) {
      panel.style.display = 'flex';
    }
  }

  private hideShopPanel(): void {
    const panel = document.getElementById('shop-panel');
    if (panel) {
      panel.style.display = 'none';
    }
  }

  private setupNpcPanel(): void {
    const input = document.getElementById('npc-input') as HTMLInputElement | null;
    if (!input) {
      return;
    }

    input.addEventListener('keydown', (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        const text = input.value.trim();
        if (text.length > 0 && this.activeNpcId) {
          void this.connection.sayToNpcAsync(this.activeNpcId, text);
          input.value = '';
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (this.activeNpcId) {
          void this.connection.endNpcConversationAsync(this.activeNpcId);
        }
        this.activeNpcId = null;
        this.hideDialoguePanel();
        this.hideShopPanel();
        input.blur();
      }
    });
  }

  private setupCloseButtons(): void {
    const handlers: Array<[string, () => void]> = [
      ['data-close-quest-log', () => this.toggleQuestLog()],
      ['data-close-inventory', () => this.toggleInventory()],
      ['data-close-corpse', () => this.closeCorpsePanel()],
      ['data-close-npc', () => {
        if (this.activeNpcId) {
          void this.connection.endNpcConversationAsync(this.activeNpcId);
        }
        this.activeNpcId = null;
        this.hideDialoguePanel();
        this.hideShopPanel();
        this.refreshQuestLog();
      }],
      ['data-close-shop', () => this.hideShopPanel()],
      ['data-close-skills', () => this.toggleSkillsPanel()],
      ['data-close-bank', () => this.closeBankPanel()],
    ];

    for (const [attr, handler] of handlers) {
      const el = document.querySelector(`[${attr}]`);
      if (el) {
        el.addEventListener('click', handler);
      }
    }
  }

  private setupFloatingActions(): void {
    const inv = document.getElementById('floating-inventory');
    if (inv) {
      inv.addEventListener('click', () => this.toggleInventory());
    }
    const quests = document.getElementById('floating-quests');
    if (quests) {
      quests.addEventListener('click', () => this.toggleQuestLog());
    }
    const skills = document.getElementById('floating-skills');
    if (skills) {
      skills.addEventListener('click', () => this.toggleSkillsPanel());
    }
  }

  private setupQuestTabs(): void {
    const tabs = document.querySelectorAll<HTMLElement>('.quest-log-tab');
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const which = tab.dataset.tab;
        if (which === 'active' || which === 'available') {
          this.selectQuestTab(which);
        }
      });
    });
  }

  private setupTutorialBanner(): void {
    const banner = document.getElementById('tutorial-banner');
    const dismiss = document.getElementById('tutorial-banner-dismiss');
    if (!banner || !dismiss) {
      return;
    }

    dismiss.addEventListener('click', () => {
      banner.style.display = 'none';
    });
  }

  private showTutorialBanner(): void {
    const banner = document.getElementById('tutorial-banner');
    if (banner) {
      banner.style.display = 'flex';
    }
  }

  private setupMinimap(map: Phaser.Tilemaps.Tilemap): void {
    const canvas = document.getElementById('minimap-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    const layer = map.getLayer('Ground');
    this.minimapRenderer = new MinimapRenderer(canvas, {
      width: map.width,
      height: map.height,
      tileAt: (x, y) => layer?.data[y]?.[x]?.index ?? 0,
      solidTiles: SOLID_MAP_TILE_IDS,
    });
    this.minimapDirty = true;
  }

  private setupPointerInteractions(): void {
    // Click-to-attack creatures and click-to-talk-to-NPC.
    // The pointer is in world coordinates; we walk the entity maps and
    // pick the closest hit within a 20px radius of the click.
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.entered) {
        return;
      }

      const wx = pointer.worldX;
      const wy = pointer.worldY;

      // NPCs take priority over creatures when both overlap a click.
      const npcHit = closestHit(this.npcs.values(), wx, wy, 20);
      if (npcHit) {
        this.activeNpcId = npcHit.npcId;
        const distance = Math.abs(npcHit.pixelX / TILE_SIZE - this.currentTileX)
          + Math.abs(npcHit.pixelY / TILE_SIZE - this.currentTileY);
        if (distance <= 2) {
          void this.connection.interactWithNpcAsync(npcHit.npcId);
        } else {
          this.addSystemMessage(`You need to get closer to talk to ${npcHit.name}.`);
        }
        return;
      }

      const creatureHit = closestHit(this.creatures.values(), wx, wy, 20);
      if (creatureHit) {
        this.selectTarget(creatureHit.creatureId);
        this.tryAttack(creatureHit.creatureId);
        return;
      }

      const groundHit = closestHit(this.groundItems.values(), wx, wy, 20);
      if (groundHit) {
        const dist = Math.max(
          Math.abs(groundHit.tileX - this.currentTileX),
          Math.abs(groundHit.tileY - this.currentTileY),
        );
        if (dist <= 1) {
          void this.connection.pickUpGroundItemAsync(groundHit.groundItemId);
        } else {
          this.addSystemMessage('You need to get closer to pick that up.');
        }
      }
    });
  }
}
