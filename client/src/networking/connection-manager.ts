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
    conn.onreconnected(() => this.emit('Connected'));
    conn.onclose(() => this.emit('Disconnected'));
    return conn;
  }

  public setGameEvents(events: GameEvents): void {
    this.connection.on('PlayerMoved', (event: PlayerMovedEvent) => {
      events.onPlayerMoved(event);
    });
    this.connection.on('MoveRejected', (event: MoveRejectedEvent) => {
      events.onMoveRejected(event);
    });
    this.connection.on('PlayerEntered', (event: PlayerEnteredEvent) => {
      events.onPlayerEntered(event);
    });
    this.connection.on('PlayerLeft', (event: PlayerLeftEvent) => {
      events.onPlayerLeft(event);
    });
    this.connection.on('OtherPlayerMoved', (event: OtherPlayerMovedEvent) => {
      events.onOtherPlayerMoved(event);
    });
    this.connection.on('ChatMessage', (event: ChatMessageEvent) => {
      events.onChatMessage(event);
    });
    this.connection.on('ChatRejected', (event: ChatRejectedEvent) => {
      events.onChatRejected(event);
    });
    this.connection.on('CreatureMoved', (event: CreatureMovedEvent) => {
      events.onCreatureMoved(event);
    });
    this.connection.on('CreatureEntered', (event: CreatureEnteredEvent) => {
      events.onCreatureEntered(event);
    });
    this.connection.on('CreatureLeft', (event: CreatureLeftEvent) => {
      events.onCreatureLeft(event);
    });
    this.connection.on('CreatureDamaged', (event: CreatureDamagedEvent) => {
      events.onCreatureDamaged(event);
    });
    this.connection.on('CreatureDied', (event: CreatureDiedEvent) => {
      events.onCreatureDied(event);
    });
    this.connection.on('CreatureRespawned', (event: CreatureRespawnedEvent) => {
      events.onCreatureRespawned(event);
    });
    this.connection.on('PlayerHealthChanged', (event: PlayerHealthChangedEvent) => {
      events.onPlayerHealthChanged(event);
    });
    this.connection.on('PlayerDamaged', (event: PlayerDamagedEvent) => {
      events.onPlayerDamaged(event);
    });
    this.connection.on('PlayerDefeated', (event: PlayerDefeatedEvent) => {
      events.onPlayerDefeated(event);
    });
    this.connection.on('ExperienceGained', (event: ExperienceGainedEvent) => {
      events.onExperienceGained(event);
    });
    this.connection.on('AttackRejected', (event: AttackRejectedEvent) => {
      events.onAttackRejected(event);
    });
    this.connection.on('CorpseCreated', (event: CorpseCreatedEvent) => {
      events.onCorpseCreated(event);
    });
    this.connection.on('CorpseRemoved', (event: CorpseRemovedEvent) => {
      events.onCorpseRemoved(event);
    });
    this.connection.on('ItemPickedUp', (event: ItemPickedUpEvent) => {
      events.onItemPickedUp(event);
    });
    this.connection.on('InventoryUpdated', (event: InventoryUpdatedEvent) => {
      events.onInventoryUpdated(event);
    });
    this.connection.on('InventoryRejected', (event: InventoryRejectedEvent) => {
      events.onInventoryRejected(event);
    });
    this.connection.on('GroundItemCreated', (event: GroundItemCreatedEvent) => {
      events.onGroundItemCreated(event);
    });
    this.connection.on('GroundItemRemoved', (event: GroundItemRemovedEvent) => {
      events.onGroundItemRemoved(event);
    });
    this.connection.on('GroundItemRejected', (event: GroundItemRejectedEvent) => {
      events.onGroundItemRejected(event);
    });
    this.connection.on('BankSnapshot', (event: BankSnapshotEvent) => {
      events.onBankSnapshot(event);
    });
    this.connection.on('BankUpdated', (event: BankUpdatedEvent) => {
      events.onBankUpdated(event);
    });
    this.connection.on('BankRejected', (event: BankRejectedEvent) => {
      events.onBankRejected(event);
    });
    this.connection.on('NpcEntered', (event: NpcEnteredEvent) => {
      events.onNpcEntered(event);
    });
    this.connection.on('NpcLeft', (event: NpcLeftEvent) => {
      events.onNpcLeft(event);
    });
    this.connection.on('DialogueResponse', (event: DialogueResponseEvent) => {
      events.onDialogueResponse(event);
    });
    this.connection.on('ShopOpened', (event: ShopOpenedEvent) => {
      events.onShopOpened(event);
    });
    this.connection.on('ShopClosed', (event: ShopClosedEvent) => {
      events.onShopClosed(event);
    });
    this.connection.on('PurchaseResult', (event: PurchaseResultEvent) => {
      events.onPurchaseResult(event);
    });
    this.connection.on('ShopRejected', (event: ShopRejectedEvent) => {
      events.onShopRejected(event);
    });
    this.connection.on('NpcRejected', (event: ShopRejectedEvent) => {
      events.onShopRejected(event);
    });
    this.connection.on('HealthChanged', (event: HealthChangedEvent) => {
      events.onHealthChanged(event);
    });
    this.connection.on('QuestAccepted', (event: QuestAcceptedEvent) => {
      events.onQuestAccepted(event);
    });
    this.connection.on('QuestProgress', (event: QuestProgressEvent) => {
      events.onQuestProgress(event);
    });
    this.connection.on('QuestCompleted', (event: QuestCompletedEvent) => {
      events.onQuestCompleted(event);
    });
    this.connection.on('QuestLogSnapshot', (event: QuestLogSnapshot) => {
      events.onQuestLogSnapshot(event);
    });
    this.connection.on('QuestRejected', (event: QuestRejectedEvent) => {
      events.onQuestRejected(event);
    });
    this.connection.on('DoorUnlocked', (event: DoorUnlockedEvent) => {
      events.onDoorUnlocked(event);
    });
    this.connection.on('SkillProgress', (event: SkillProgressEvent) => {
      events.onSkillProgress(event);
    });
    this.connection.on('LevelUp', (event: LevelUpEvent) => {
      events.onLevelUp(event);
    });
    this.connection.on('DeathPenalty', (event: DeathPenaltyEvent) => {
      events.onDeathPenalty(event);
    });
    this.connection.onreconnected(() => {
      events.onReconnected();
    });
    this.connection.onclose(() => {
      events.onDisconnected();
    });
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
