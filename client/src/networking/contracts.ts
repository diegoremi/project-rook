export interface PlayerInfo {
  playerId: string;
  displayName: string;
  colorHex: string;
  x: number;
  y: number;
  direction: string;
}

export interface CreatureInfo {
  creatureId: string;
  definitionId: string;
  name: string;
  x: number;
  y: number;
  health: number;
  maxHealth: number;
  direction: string;
}

export interface WorldSnapshot {
  self: PlayerInfo;
  nearbyPlayers: PlayerInfo[];
  nearbyCreatures: CreatureInfo[];
  nearbyNpcs: NpcInfo[];
  health: number;
  maxHealth: number;
  experience: number;
  level: number;
  skills: SkillInfo[];
  maxCarryWeight: number;
  currentCarryWeight: number;
  doors: DoorInfo[];
  nearbyGroundItems?: GroundItemInfo[];
}

export interface GroundItemInfo {
  groundItemId: string;
  itemId: string;
  itemName: string;
  quantity: number;
  x: number;
  y: number;
}

export interface GroundItemCreatedEvent {
  groundItemId: string;
  itemId: string;
  itemName: string;
  quantity: number;
  x: number;
  y: number;
}

export interface GroundItemRemovedEvent {
  groundItemId: string;
}

export interface GroundItemRejectedEvent {
  reason: string;
}

export interface BankSlotInfo {
  itemId: string;
  quantity: number;
  slotIndex: number;
}

export interface BankSnapshotEvent {
  capacity: number;
  slots: BankSlotInfo[];
  walletCopperValue: number;
}

export interface BankUpdatedEvent {
  slots: BankSlotInfo[];
  walletCopperValue: number;
}

export interface BankRejectedEvent {
  reason: string;
}

export interface DoorInfo {
  doorId: string;
  x: number;
  y: number;
  name: string;
}

export interface PlayerSnapshot {
  playerId: string;
  x: number;
  y: number;
  direction: string;
}

export interface PlayerMovedEvent {
  playerId: string;
  x: number;
  y: number;
  direction: string;
}

export interface MoveRejectedEvent {
  reason: string;
}

export interface PlayerEnteredEvent {
  playerId: string;
  displayName: string;
  colorHex: string;
  x: number;
  y: number;
  direction: string;
}

export interface PlayerLeftEvent {
  playerId: string;
}

export interface OtherPlayerMovedEvent {
  playerId: string;
  x: number;
  y: number;
  direction: string;
}

export interface ChatMessageEvent {
  playerId: string;
  displayName: string;
  colorHex: string;
  message: string;
}

export interface ChatRejectedEvent {
  reason: string;
}

export interface CreatureMovedEvent {
  creatureId: string;
  x: number;
  y: number;
  direction: string;
}

export interface CreatureEnteredEvent {
  creatureId: string;
  definitionId: string;
  name: string;
  x: number;
  y: number;
  health: number;
  maxHealth: number;
  direction: string;
}

export interface CreatureLeftEvent {
  creatureId: string;
}

export interface CreatureDamagedEvent {
  creatureId: string;
  damage: number;
  remainingHealth: number;
}

export interface CreatureDiedEvent {
  creatureId: string;
  killerPlayerId: string;
}

export interface CreatureRespawnedEvent {
  creatureId: string;
  definitionId: string;
  name: string;
  x: number;
  y: number;
  health: number;
  maxHealth: number;
  direction: string;
}

export interface PlayerHealthChangedEvent {
  health: number;
  maxHealth: number;
}

export interface PlayerDamagedEvent {
  damage: number;
  remainingHealth: number;
  maxHealth: number;
}

export type PlayerDefeatedEvent = Record<string, never>;

export interface ExperienceGainedEvent {
  experienceGained: number;
  totalExperience: number;
  level: number;
  totalExperienceForLevel: number;
}

export interface AttackRejectedEvent {
  reason: string;
}

export interface ItemStackInfo {
  itemId: string;
  itemName: string;
  quantity: number;
  category: string;
  equipmentSlot: string | null;
  slotIndex: number;
}

export interface InventorySnapshot {
  head: ItemStackInfo | null;
  armor: ItemStackInfo | null;
  legs: ItemStackInfo | null;
  feet: ItemStackInfo | null;
  mainHand: ItemStackInfo | null;
  offHand: ItemStackInfo | null;
  backpack: ItemStackInfo | null;
  backpackItems: ItemStackInfo[];
  backpackCapacity: number;
  attack: number;
  defense: number;
  currentCarryWeight: number;
  maxCarryWeight: number;
}

export interface CorpseItemInfo {
  itemId: string;
  itemName: string;
  quantity: number;
  slotIndex: number;
}

export interface CorpseInfo {
  corpseId: string;
  x: number;
  y: number;
  creatureName: string;
  items: CorpseItemInfo[];
}

export interface CorpseCreatedEvent {
  corpseId: string;
  x: number;
  y: number;
  creatureName: string;
  items: CorpseItemInfo[];
}

export interface CorpseRemovedEvent {
  corpseId: string;
}

export interface ItemPickedUpEvent {
  corpseId: string;
  slotIndex: number;
  itemId: string;
  itemName: string;
  quantity: number;
  corpseEmptied: boolean;
}

export interface InventoryUpdatedEvent {
  inventory: InventorySnapshot;
}

export interface InventoryRejectedEvent {
  reason: string;
}

export interface NpcInfo {
  npcId: string;
  name: string;
  colorHex: string;
  x: number;
  y: number;
}

export interface NpcEnteredEvent {
  npcId: string;
  name: string;
  colorHex: string;
  x: number;
  y: number;
}

export interface NpcLeftEvent {
  npcId: string;
}

export type NpcAction = 'greet' | 'say' | 'openShop' | 'heal' | 'farewell' | 'acceptQuest' | 'turnInQuest';

export interface DialogueLine {
  npcName: string;
  text: string;
  action: string;
  shopId: string | null;
  questId: string | null;
}

export interface DialogueResponseEvent {
  npcId: string;
  line: DialogueLine;
}

export interface ShopItemInfoContract {
  itemId: string;
  itemName: string;
  buyPrice: number;
  sellPrice: number;
  category: string;
  equipmentSlot: string | null;
  stackable: boolean;
  maxStack: number;
}

export interface ShopOpenedEvent {
  npcId: string;
  shopId: string;
  items: ShopItemInfoContract[];
}

export interface ShopClosedEvent {
  npcId: string;
}

export interface PurchaseResultEvent {
  npcId: string;
  itemId: string;
  itemName: string;
  quantity: number;
  priceCharged: number;
  pricePaid: number;
  message: string;
}

export interface ShopRejectedEvent {
  npcId: string;
  reason: string;
}

export interface HealthChangedEvent {
  health: number;
  maxHealth: number;
  priceCharged: number;
  npcName: string;
}

export interface QuestObjectiveInfo {
  objectiveId: string;
  description: string;
  currentQuantity: number;
  requiredQuantity: number;
  completed: boolean;
}

export interface QuestInfo {
  questId: string;
  name: string;
  description: string;
  state: string;
  objectives: QuestObjectiveInfo[];
  locked?: boolean;
  lockedReason?: string | null;
}

export interface QuestAcceptedEvent {
  questId: string;
  name: string;
  description: string;
  objectives: QuestObjectiveInfo[];
}

export interface QuestProgressEvent {
  questId: string;
  objectives: QuestObjectiveInfo[];
  state: string;
}

export interface QuestCompletedEvent {
  questId: string;
  name: string;
  rewardSummary: string;
}

export interface QuestLogSnapshot {
  active: QuestInfo[];
  available: QuestInfo[];
  nearNpcId: string | null;
}

export interface QuestRejectedEvent {
  reason: string;
}

export interface DoorUnlockedEvent {
  doorId: string;
  x: number;
  y: number;
}

export interface SkillInfo {
  skillType: string;
  progress: number;
  level: number;
}

export interface SkillsSnapshot {
  skills: SkillInfo[];
}

export interface SkillProgressEvent {
  skillType: string;
  progress: number;
  level: number;
  levelsGained: number;
}

export interface LevelUpEvent {
  newLevel: number;
  maxHealth: number;
  attack: number;
  defense: number;
  maxCarryWeight: number;
  health: number;
}

export interface DeathPenaltyEvent {
  xpLost: number;
  xpRemaining: number;
  level: number;
  levelDropped: boolean;
  summary: string;
}

export type Direction = 'North' | 'South' | 'East' | 'West';

export interface AccountInfo {
  accountId: string;
  displayName: string;
  token: string;
  expiresAt: string;
}

export interface CharacterSummary {
  id: string;
  name: string;
  level: number;
  health: number;
  maxHealth: number;
  experience: number;
  lastSavedAt: string | null;
}

export interface AuthError {
  error: string;
}

export interface AuthSession {
  account: AccountInfo;
}
