import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr';
import type { ConnectionState } from '../ui/connection-status';
import type {
  AttackRejectedEvent,
  BankRejectedEvent,
  BankSnapshotEvent,
  BankUpdatedEvent,
  ChatMessageEvent,
  ChatRejectedEvent,
  CorpseCreatedEvent,
  CorpseInfo,
  CorpseRemovedEvent,
  CreatureDamagedEvent,
  CreatureDiedEvent,
  CreatureEnteredEvent,
  CreatureLeftEvent,
  CreatureMovedEvent,
  CreatureRespawnedEvent,
  DeathPenaltyEvent,
  DialogueResponseEvent,
  Direction,
  DoorUnlockedEvent,
  ExperienceGainedEvent,
  GroundItemCreatedEvent,
  GroundItemRejectedEvent,
  GroundItemRemovedEvent,
  HealthChangedEvent,
  InventoryRejectedEvent,
  InventorySnapshot,
  InventoryUpdatedEvent,
  ItemPickedUpEvent,
  LevelUpEvent,
  MoveRejectedEvent,
  NpcEnteredEvent,
  NpcLeftEvent,
  OtherPlayerMovedEvent,
  PlayerDamagedEvent,
  PlayerDefeatedEvent,
  PlayerEnteredEvent,
  PlayerHealthChangedEvent,
  PlayerLeftEvent,
  PlayerMovedEvent,
  PurchaseResultEvent,
  QuestAcceptedEvent,
  QuestCompletedEvent,
  QuestLogSnapshot,
  QuestProgressEvent,
  QuestRejectedEvent,
  ShopClosedEvent,
  ShopOpenedEvent,
  ShopRejectedEvent,
  SkillProgressEvent,
  WorldSnapshot,
} from './contracts';

export interface ConnectionEvents {
  onStateChange(state: ConnectionState): void;
}

export interface GameEvents {
  onPlayerMoved(event: PlayerMovedEvent): void;
  onMoveRejected(event: MoveRejectedEvent): void;
  onPlayerEntered(event: PlayerEnteredEvent): void;
  onPlayerLeft(event: PlayerLeftEvent): void;
  onOtherPlayerMoved(event: OtherPlayerMovedEvent): void;
  onChatMessage(event: ChatMessageEvent): void;
  onChatRejected(event: ChatRejectedEvent): void;
  onCreatureMoved(event: CreatureMovedEvent): void;
  onCreatureEntered(event: CreatureEnteredEvent): void;
  onCreatureLeft(event: CreatureLeftEvent): void;
  onCreatureDamaged(event: CreatureDamagedEvent): void;
  onCreatureDied(event: CreatureDiedEvent): void;
  onCreatureRespawned(event: CreatureRespawnedEvent): void;
  onPlayerHealthChanged(event: PlayerHealthChangedEvent): void;
  onPlayerDamaged(event: PlayerDamagedEvent): void;
  onPlayerDefeated(event: PlayerDefeatedEvent): void;
  onExperienceGained(event: ExperienceGainedEvent): void;
  onAttackRejected(event: AttackRejectedEvent): void;
  onCorpseCreated(event: CorpseCreatedEvent): void;
  onCorpseRemoved(event: CorpseRemovedEvent): void;
  onItemPickedUp(event: ItemPickedUpEvent): void;
  onInventoryUpdated(event: InventoryUpdatedEvent): void;
  onInventoryRejected(event: InventoryRejectedEvent): void;
  onGroundItemCreated(event: GroundItemCreatedEvent): void;
  onGroundItemRemoved(event: GroundItemRemovedEvent): void;
  onGroundItemRejected(event: GroundItemRejectedEvent): void;
  onBankSnapshot(event: BankSnapshotEvent): void;
  onBankUpdated(event: BankUpdatedEvent): void;
  onBankRejected(event: BankRejectedEvent): void;
  onNpcEntered(event: NpcEnteredEvent): void;
  onNpcLeft(event: NpcLeftEvent): void;
  onDialogueResponse(event: DialogueResponseEvent): void;
  onShopOpened(event: ShopOpenedEvent): void;
  onShopClosed(event: ShopClosedEvent): void;
  onPurchaseResult(event: PurchaseResultEvent): void;
  onShopRejected(event: ShopRejectedEvent): void;
  onHealthChanged(event: HealthChangedEvent): void;
  onQuestAccepted(event: QuestAcceptedEvent): void;
  onQuestProgress(event: QuestProgressEvent): void;
  onQuestCompleted(event: QuestCompletedEvent): void;
  onQuestLogSnapshot(event: QuestLogSnapshot): void;
  onQuestRejected(event: QuestRejectedEvent): void;
  onDoorUnlocked(event: DoorUnlockedEvent): void;
  onSkillProgress(event: SkillProgressEvent): void;
  onLevelUp(event: LevelUpEvent): void;
  onDeathPenalty(event: DeathPenaltyEvent): void;
  onReconnected(): void;
  onDisconnected(): void;
}

const SERVER_URL_DEFAULT = 'http://localhost:5115/gamehub';
const RECONNECT_DELAYS_MS: number[] = [0, 2_000, 5_000, 10_000];

export class ConnectionManager {
  private readonly connection: HubConnection;
  private readonly events: ConnectionEvents;
  private readonly serverUrl: string;
  private accessToken: string | null = null;
  private gameEvents?: GameEvents;

  constructor(events: ConnectionEvents, serverUrl: string = SERVER_URL_DEFAULT) {
    this.events = events;
    this.serverUrl = serverUrl;
    this.connection = this.buildConnection();
  }

  public setAccessToken(token: string | null): void {
    this.accessToken = token;
  }

  private buildConnection(): HubConnection {
    const builder = new HubConnectionBuilder()
      .withUrl(this.serverUrl, {
        accessTokenFactory: () => this.accessToken ?? '',
      })
      .withAutomaticReconnect(RECONNECT_DELAYS_MS)
      .configureLogging(LogLevel.Information);

    const conn = builder.build();

    conn.onreconnecting(() => this.emit('Reconnecting'));
    conn.onreconnected(() => {
      this.emit('Connected');
      this.gameEvents?.onReconnected();
    });
    conn.onclose(() => {
      this.emit('Disconnected');
      this.gameEvents?.onDisconnected();
    });

    // Bind once per connection, even if a restarted scene replaces its callbacks.
    conn.on('PlayerMoved', (event: PlayerMovedEvent) => this.gameEvents?.onPlayerMoved(event));
    conn.on('MoveRejected', (event: MoveRejectedEvent) => this.gameEvents?.onMoveRejected(event));
    conn.on('PlayerEntered', (event: PlayerEnteredEvent) => this.gameEvents?.onPlayerEntered(event));
    conn.on('PlayerLeft', (event: PlayerLeftEvent) => this.gameEvents?.onPlayerLeft(event));
    conn.on('OtherPlayerMoved', (event: OtherPlayerMovedEvent) => this.gameEvents?.onOtherPlayerMoved(event));
    conn.on('ChatMessage', (event: ChatMessageEvent) => this.gameEvents?.onChatMessage(event));
    conn.on('ChatRejected', (event: ChatRejectedEvent) => this.gameEvents?.onChatRejected(event));
    conn.on('CreatureMoved', (event: CreatureMovedEvent) => this.gameEvents?.onCreatureMoved(event));
    conn.on('CreatureEntered', (event: CreatureEnteredEvent) => this.gameEvents?.onCreatureEntered(event));
    conn.on('CreatureLeft', (event: CreatureLeftEvent) => this.gameEvents?.onCreatureLeft(event));
    conn.on('CreatureDamaged', (event: CreatureDamagedEvent) => this.gameEvents?.onCreatureDamaged(event));
    conn.on('CreatureDied', (event: CreatureDiedEvent) => this.gameEvents?.onCreatureDied(event));
    conn.on('CreatureRespawned', (event: CreatureRespawnedEvent) => this.gameEvents?.onCreatureRespawned(event));
    conn.on('PlayerHealthChanged', (event: PlayerHealthChangedEvent) => this.gameEvents?.onPlayerHealthChanged(event));
    conn.on('PlayerDamaged', (event: PlayerDamagedEvent) => this.gameEvents?.onPlayerDamaged(event));
    conn.on('PlayerDefeated', (event: PlayerDefeatedEvent) => this.gameEvents?.onPlayerDefeated(event));
    conn.on('ExperienceGained', (event: ExperienceGainedEvent) => this.gameEvents?.onExperienceGained(event));
    conn.on('AttackRejected', (event: AttackRejectedEvent) => this.gameEvents?.onAttackRejected(event));
    conn.on('CorpseCreated', (event: CorpseCreatedEvent) => this.gameEvents?.onCorpseCreated(event));
    conn.on('CorpseRemoved', (event: CorpseRemovedEvent) => this.gameEvents?.onCorpseRemoved(event));
    conn.on('ItemPickedUp', (event: ItemPickedUpEvent) => this.gameEvents?.onItemPickedUp(event));
    conn.on('InventoryUpdated', (event: InventoryUpdatedEvent) => this.gameEvents?.onInventoryUpdated(event));
    conn.on('InventoryRejected', (event: InventoryRejectedEvent) => this.gameEvents?.onInventoryRejected(event));
    conn.on('GroundItemCreated', (event: GroundItemCreatedEvent) => this.gameEvents?.onGroundItemCreated(event));
    conn.on('GroundItemRemoved', (event: GroundItemRemovedEvent) => this.gameEvents?.onGroundItemRemoved(event));
    conn.on('GroundItemRejected', (event: GroundItemRejectedEvent) => this.gameEvents?.onGroundItemRejected(event));
    conn.on('BankSnapshot', (event: BankSnapshotEvent) => this.gameEvents?.onBankSnapshot(event));
    conn.on('BankUpdated', (event: BankUpdatedEvent) => this.gameEvents?.onBankUpdated(event));
    conn.on('BankRejected', (event: BankRejectedEvent) => this.gameEvents?.onBankRejected(event));
    conn.on('NpcEntered', (event: NpcEnteredEvent) => this.gameEvents?.onNpcEntered(event));
    conn.on('NpcLeft', (event: NpcLeftEvent) => this.gameEvents?.onNpcLeft(event));
    conn.on('DialogueResponse', (event: DialogueResponseEvent) => this.gameEvents?.onDialogueResponse(event));
    conn.on('ShopOpened', (event: ShopOpenedEvent) => this.gameEvents?.onShopOpened(event));
    conn.on('ShopClosed', (event: ShopClosedEvent) => this.gameEvents?.onShopClosed(event));
    conn.on('PurchaseResult', (event: PurchaseResultEvent) => this.gameEvents?.onPurchaseResult(event));
    conn.on('ShopRejected', (event: ShopRejectedEvent) => this.gameEvents?.onShopRejected(event));
    conn.on('NpcRejected', (event: ShopRejectedEvent) => this.gameEvents?.onShopRejected(event));
    conn.on('HealthChanged', (event: HealthChangedEvent) => this.gameEvents?.onHealthChanged(event));
    conn.on('QuestAccepted', (event: QuestAcceptedEvent) => this.gameEvents?.onQuestAccepted(event));
    conn.on('QuestProgress', (event: QuestProgressEvent) => this.gameEvents?.onQuestProgress(event));
    conn.on('QuestCompleted', (event: QuestCompletedEvent) => this.gameEvents?.onQuestCompleted(event));
    conn.on('QuestLogSnapshot', (event: QuestLogSnapshot) => this.gameEvents?.onQuestLogSnapshot(event));
    conn.on('QuestRejected', (event: QuestRejectedEvent) => this.gameEvents?.onQuestRejected(event));
    conn.on('DoorUnlocked', (event: DoorUnlockedEvent) => this.gameEvents?.onDoorUnlocked(event));
    conn.on('SkillProgress', (event: SkillProgressEvent) => this.gameEvents?.onSkillProgress(event));
    conn.on('LevelUp', (event: LevelUpEvent) => this.gameEvents?.onLevelUp(event));
    conn.on('DeathPenalty', (event: DeathPenaltyEvent) => this.gameEvents?.onDeathPenalty(event));
    return conn;
  }

  public setGameEvents(events: GameEvents): void {
    this.gameEvents = events;
  }

  public async startAsync(): Promise<void> {
    this.emit('Connecting');
    try {
      await this.connection.start();
      this.emit('Connected');
    } catch {
      this.emit('Disconnected');
    }
  }

  public async stopAsync(): Promise<void> {
    await this.connection.stop();
  }

  public async enterWorldAsync(characterId: string): Promise<WorldSnapshot> {
    return await this.connection.invoke<WorldSnapshot>('EnterWorld', characterId);
  }

  public async moveRequestedAsync(direction: Direction): Promise<void> {
    await this.connection.invoke('MoveRequested', direction);
  }

  public async attackRequestedAsync(creatureId: string): Promise<void> {
    await this.connection.invoke('AttackRequested', creatureId);
  }

  public async sendChatMessageAsync(text: string): Promise<void> {
    await this.connection.send('SendChatMessage', text);
  }

  public async openCorpseAsync(corpseId: string): Promise<CorpseInfo | null> {
    return await this.connection.invoke<CorpseInfo | null>('OpenCorpse', corpseId);
  }

  public async pickUpItemAsync(corpseId: string, slotIndex: number): Promise<void> {
    await this.connection.invoke('PickUpItem', corpseId, slotIndex);
  }

  public async dropItemAsync(backpackSlotIndex: number, quantity: number): Promise<void> {
    await this.connection.invoke('DropItem', backpackSlotIndex, quantity);
  }

  public async pickUpGroundItemAsync(groundItemId: string): Promise<void> {
    await this.connection.invoke('PickUpGroundItem', groundItemId);
  }

  public async openBankAsync(): Promise<BankSnapshotEvent | null> {
    return await this.connection.invoke<BankSnapshotEvent | null>('OpenBank');
  }

  public async depositItemToBankAsync(backpackSlotIndex: number, quantity: number): Promise<void> {
    await this.connection.invoke('DepositItemToBank', backpackSlotIndex, quantity);
  }

  public async withdrawItemFromBankAsync(bankSlotIndex: number, quantity: number): Promise<void> {
    await this.connection.invoke('WithdrawItemFromBank', bankSlotIndex, quantity);
  }

  public async equipItemAsync(backpackSlotIndex: number): Promise<void> {
    await this.connection.invoke('EquipItem', backpackSlotIndex);
  }

  public async unequipItemAsync(equipmentSlot: string): Promise<void> {
    await this.connection.invoke('UnequipItem', equipmentSlot);
  }

  public async splitStackAsync(fromSlot: number, quantity: number, toSlot: number): Promise<void> {
    await this.connection.invoke('SplitStack', fromSlot, quantity, toSlot);
  }

  public async useItemAsync(backpackSlotIndex: number): Promise<void> {
    await this.connection.invoke('UseItem', backpackSlotIndex);
  }

  public async getInventoryAsync(): Promise<InventorySnapshot> {
    return await this.connection.invoke<InventorySnapshot>('GetInventory');
  }

  public async interactWithNpcAsync(npcId: string): Promise<void> {
    await this.connection.invoke('InteractWithNpc', npcId);
  }

  public async sayToNpcAsync(npcId: string, keyword: string): Promise<void> {
    await this.connection.invoke('SayToNpc', npcId, keyword);
  }

  public async buyFromNpcAsync(npcId: string, itemId: string, quantity: number): Promise<void> {
    await this.connection.invoke('BuyFromNpc', npcId, itemId, quantity);
  }

  public async sellToNpcAsync(npcId: string, itemId: string, quantity: number): Promise<void> {
    await this.connection.invoke('SellToNpc', npcId, itemId, quantity);
  }

  public async endNpcConversationAsync(npcId: string): Promise<void> {
    await this.connection.invoke('EndNpcConversation', npcId);
  }

  public async acceptQuestAsync(questId: string): Promise<void> {
    await this.connection.invoke('AcceptQuest', questId);
  }

  public async turnInQuestAsync(questId: string): Promise<void> {
    await this.connection.invoke('TurnInQuest', questId);
  }

  public async getQuestLogAsync(nearNpcId?: string): Promise<QuestLogSnapshot> {
    return await this.connection.invoke<QuestLogSnapshot>('GetQuestLog', nearNpcId ?? null);
  }

  public get hubState(): HubConnectionState {
    return this.connection.state;
  }

  private emit(state: ConnectionState): void {
    this.events.onStateChange(state);
  }
}
