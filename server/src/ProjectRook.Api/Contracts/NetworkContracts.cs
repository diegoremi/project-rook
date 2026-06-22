namespace ProjectRook.Api.Contracts;

public sealed record PlayerSnapshot(string PlayerId, int X, int Y, string Direction);

public sealed record PlayerMovedEvent(string PlayerId, int X, int Y, string Direction);

public sealed record MoveRejectedEvent(string Reason);

public sealed record PlayerInfo(string PlayerId, string DisplayName, string ColorHex, int X, int Y, string Direction);

public sealed record CreatureInfo(string CreatureId, string DefinitionId, string Name, int X, int Y, int Health, int MaxHealth, string Direction);

public sealed record WorldSnapshot(
    PlayerInfo Self,
    PlayerInfo[] NearbyPlayers,
    CreatureInfo[] NearbyCreatures,
    NpcInfo[] NearbyNpcs,
    int Health,
    int MaxHealth,
    int Experience,
    int Level,
    SkillInfo[] Skills,
    int MaxCarryWeight,
    int CurrentCarryWeight,
    DoorInfo[] Doors,
    GroundItemInfo[]? NearbyGroundItems = null);

public sealed record PlayerEnteredEvent(string PlayerId, string DisplayName, string ColorHex, int X, int Y, string Direction);

public sealed record PlayerLeftEvent(string PlayerId);

public sealed record OtherPlayerMovedEvent(string PlayerId, int X, int Y, string Direction);

public sealed record ChatMessageEvent(string PlayerId, string DisplayName, string ColorHex, string Message);

public sealed record ChatRejectedEvent(string Reason);

public sealed record CreatureMovedEvent(string CreatureId, int X, int Y, string Direction);

public sealed record CreatureEnteredEvent(string CreatureId, string DefinitionId, string Name, int X, int Y, int Health, int MaxHealth, string Direction);

public sealed record CreatureLeftEvent(string CreatureId);

public sealed record CreatureDamagedEvent(string CreatureId, int Damage, int RemainingHealth);

public sealed record CreatureDiedEvent(string CreatureId, string KillerPlayerId);

public sealed record CreatureRespawnedEvent(
    string CreatureId,
    string DefinitionId,
    string Name,
    int X,
    int Y,
    int Health,
    int MaxHealth,
    string Direction);

public sealed record PlayerHealthChangedEvent(int Health, int MaxHealth);

public sealed record PlayerDamagedEvent(int Damage, int RemainingHealth, int MaxHealth);

public sealed record PlayerDefeatedEvent();

public sealed record ExperienceGainedEvent(int ExperienceGained, int TotalExperience, int Level, int TotalExperienceForLevel);

public sealed record AttackRejectedEvent(string Reason);

public sealed record ItemStackInfo(string ItemId, string ItemName, int Quantity, string Category, string? EquipmentSlot, int SlotIndex);

public sealed record InventorySnapshot(
    ItemStackInfo? Head,
    ItemStackInfo? Armor,
    ItemStackInfo? Legs,
    ItemStackInfo? Feet,
    ItemStackInfo? MainHand,
    ItemStackInfo? OffHand,
    ItemStackInfo? Backpack,
    ItemStackInfo[] BackpackItems,
    int BackpackCapacity,
    int Attack,
    int Defense,
    int CurrentCarryWeight,
    int MaxCarryWeight);

public sealed record CorpseItemInfo(string ItemId, string ItemName, int Quantity, int SlotIndex);

public sealed record CorpseInfo(string CorpseId, int X, int Y, string CreatureName, CorpseItemInfo[] Items);

public sealed record CorpseCreatedEvent(string CorpseId, int X, int Y, string CreatureName, CorpseItemInfo[] Items);

public sealed record CorpseRemovedEvent(string CorpseId);

public sealed record ItemPickedUpEvent(string CorpseId, int SlotIndex, string ItemId, string ItemName, int Quantity, bool CorpseEmptied);

public sealed record GroundItemInfo(string GroundItemId, string ItemId, string ItemName, int Quantity, int X, int Y);

public sealed record GroundItemCreatedEvent(string GroundItemId, string ItemId, string ItemName, int Quantity, int X, int Y);

public sealed record GroundItemRemovedEvent(string GroundItemId);

public sealed record GroundItemRejectedEvent(string Reason);

public sealed record BankSlotInfo(string ItemId, int Quantity, int SlotIndex);

public sealed record BankSnapshotEvent(int Capacity, BankSlotInfo[] Slots, int WalletCopperValue);

public sealed record BankUpdatedEvent(BankSlotInfo[] Slots, int WalletCopperValue);

public sealed record BankRejectedEvent(string Reason);

public sealed record InventoryUpdatedEvent(InventorySnapshot Inventory);

public sealed record InventoryRejectedEvent(string Reason);

public sealed record NpcInfo(string NpcId, string Name, string ColorHex, int X, int Y);

public sealed record NpcEnteredEvent(string NpcId, string Name, string ColorHex, int X, int Y);

public sealed record NpcLeftEvent(string NpcId);

public sealed record DoorInfo(string DoorId, int X, int Y, string Name);

public sealed record DialogueLine(string NpcName, string Text, string Action, string? ShopId, string? QuestId);

public sealed record DialogueResponseEvent(string NpcId, DialogueLine Line);

public sealed record ShopItemInfoContract(
    string ItemId,
    string ItemName,
    int BuyPrice,
    int SellPrice,
    string Category,
    string? EquipmentSlot,
    bool Stackable,
    int MaxStack);

public sealed record ShopOpenedEvent(string NpcId, string ShopId, ShopItemInfoContract[] Items);

public sealed record ShopClosedEvent(string NpcId);

public sealed record PurchaseResultEvent(
    string NpcId,
    string ItemId,
    string ItemName,
    int Quantity,
    int PriceCharged,
    int PricePaid,
    string Message);

public sealed record ShopRejectedEvent(string NpcId, string Reason);

public sealed record HealthChangedEvent(int Health, int MaxHealth, int PriceCharged, string NpcName);

public sealed record QuestObjectiveInfo(string ObjectiveId, string Description, int CurrentQuantity, int RequiredQuantity, bool Completed);

public sealed record QuestInfo(
    string QuestId,
    string Name,
    string Description,
    string State,
    QuestObjectiveInfo[] Objectives,
    bool Locked = false,
    string? LockedReason = null);

public sealed record QuestAcceptedEvent(string QuestId, string Name, string Description, QuestObjectiveInfo[] Objectives);

public sealed record QuestProgressEvent(string QuestId, QuestObjectiveInfo[] Objectives, string State);

public sealed record QuestCompletedEvent(string QuestId, string Name, string RewardSummary);

public sealed record QuestLogSnapshot(QuestInfo[] Active, QuestInfo[] Available, string? NearNpcId);

public sealed record QuestRejectedEvent(string Reason);

public sealed record DoorUnlockedEvent(string DoorId, int X, int Y);

public sealed record SkillInfo(string SkillType, int Progress, int Level);

public sealed record SkillsSnapshot(SkillInfo[] Skills);

public sealed record SkillProgressEvent(string SkillType, int Progress, int Level, int LevelsGained);

public sealed record LevelUpEvent(int NewLevel, int MaxHealth, int Attack, int Defense, int MaxCarryWeight, int Health);

public sealed record DeathPenaltyEvent(int XpLost, int XpRemaining, int Level, bool LevelDropped, string Summary);
