using Microsoft.AspNetCore.SignalR;
using ProjectRook.Api.Contracts;
using ProjectRook.Api.Sessions;
using ProjectRook.Domain;
using ProjectRook.Domain.Accounts;
using ProjectRook.Domain.Banks;
using ProjectRook.Domain.Characters;
using ProjectRook.Game;
using ProjectRook.Game.Banks;
using ProjectRook.Game.Currency;
using ProjectRook.Game.Npcs;
using ProjectRook.Game.Progression;
using ProjectRook.Game.Quests;
using ProjectRook.Game.Skills;
using ProjectRook.Game.World;
using ProjectRook.Infrastructure.Auth;
using ProjectRook.Infrastructure.Persistence;
using SkillInfo = ProjectRook.Api.Contracts.SkillInfo;

namespace ProjectRook.Api.Hubs;

public sealed class GameHub : Hub
{
    private const string AccessTokenQueryKey = "access_token";
    private const int NpcInteractionRadius = 1;

    private readonly SessionStore _sessionStore;
    private readonly GameMap _map;
    private readonly MovementHandler _movementHandler;
    private readonly IClock _clock;
    private readonly ChatRateLimiter _chatRateLimiter;
    private readonly GameWorld _gameWorld;
    private readonly Dictionary<string, ItemDefinition> _itemDefinitions;
    private readonly IAuthService _authService;
    private readonly ICharacterService _characterService;
    private readonly NpcManager _npcManager;
    private readonly DialogueEngine _dialogueEngine;
    private readonly ShopService _shopService;
    private readonly QuestService _questService;
    private readonly DoorManager _doorManager;
    private readonly GroundItemManager _groundItemManager;
    private readonly BankService _bankService;
    private readonly IServiceProvider _serviceProvider;
    private readonly ILogger<GameHub> _logger;
    private readonly int _interestRadius;
    private readonly int _chatMaxLength;

    public GameHub(
        SessionStore sessionStore,
        GameMap map,
        MovementHandler movementHandler,
        IClock clock,
        ChatRateLimiter chatRateLimiter,
        GameWorld gameWorld,
        Dictionary<string, ItemDefinition> itemDefinitions,
        IAuthService authService,
        ICharacterService characterService,
        NpcManager npcManager,
        DialogueEngine dialogueEngine,
        ShopService shopService,
        QuestService questService,
        DoorManager doorManager,
        GroundItemManager groundItemManager,
        BankService bankService,
        IServiceProvider serviceProvider,
        GameHubOptions options,
        ILogger<GameHub> logger)
    {
        _sessionStore = sessionStore;
        _map = map;
        _movementHandler = movementHandler;
        _clock = clock;
        _chatRateLimiter = chatRateLimiter;
        _gameWorld = gameWorld;
        _itemDefinitions = itemDefinitions;
        _authService = authService;
        _characterService = characterService;
        _npcManager = npcManager;
        _dialogueEngine = dialogueEngine;
        _shopService = shopService;
        _questService = questService;
        _doorManager = doorManager;
        _groundItemManager = groundItemManager;
        _bankService = bankService;
        _serviceProvider = serviceProvider;
        _interestRadius = options.InterestRadius;
        _chatMaxLength = options.ChatMaxLength;
        _logger = logger;
    }

    public override async Task OnConnectedAsync()
    {
        string? token = ResolveAccessToken();
        if (string.IsNullOrEmpty(token))
        {
            _logger.LogWarning("Connection {ConnectionId} rejected: no access token.", Context.ConnectionId);
            Context.Abort();
            return;
        }

        Account? account = await _authService.ValidateTokenAsync(token, Context.ConnectionAborted);
        if (account is null)
        {
            _logger.LogWarning("Connection {ConnectionId} rejected: invalid token.", Context.ConnectionId);
            Context.Abort();
            return;
        }

        Context.Items["AccountId"] = account.Id;
        Context.Items["AccountDisplayName"] = account.DisplayName;

        await base.OnConnectedAsync();
    }

    public async Task<WorldSnapshot> EnterWorld(string characterIdString)
    {
        Guid? accountId = await GetAuthenticatedAccountIdAsync();
        if (accountId is null)
        {
            throw new HubException("Not authenticated.");
        }

        if (!Guid.TryParse(characterIdString, out Guid characterId))
        {
            throw new HubException("Invalid character id.");
        }

        CharacterLoadResult loadResult = await _characterService.LoadAsync(accountId.Value, characterId, Context.ConnectionAborted);
        if (!loadResult.Success || loadResult.Character is null)
        {
            throw new HubException(loadResult.Error ?? "Cannot enter world.");
        }

        if (_sessionStore.IsCharacterActive(characterId))
        {
            throw new HubException("Character is already connected from another session.");
        }

        Character character = loadResult.Character;
        GuestSession session = _sessionStore.CreateForCharacter(character, Context.ConnectionId);

        PlayerInfo self = ToPlayerInfo(session);
        PlayerInfo[] nearby = GetNearbyPlayerInfos(session);
        CreatureInfo[] nearbyCreatures = GetNearbyCreatureInfos(session);
        NpcInfo[] nearbyNpcs = GetNearbyNpcInfos(session);
        GroundItemInfo[] nearbyGroundItems = GetNearbyGroundItemInfos(session);

        PlayerEnteredEvent enteredEvent = new(self.PlayerId, self.DisplayName, self.ColorHex, self.X, self.Y, self.Direction);
        SendToNearbyExceptSelf(session, "PlayerEntered", enteredEvent);

        session.VisibleCreatureIds = new HashSet<string>(nearbyCreatures.Select(c => c.CreatureId));
        session.VisibleCorpseIds = new HashSet<string>();
        session.VisibleNpcIds = new HashSet<string>(nearbyNpcs.Select(n => n.NpcId));
        session.VisibleGroundItemIds = new HashSet<string>(nearbyGroundItems.Select(g => g.GroundItemId));

        int currentCarryWeight = CarryWeight.CalculateInventoryWeight(session.Inventory, _itemDefinitions);
        SkillInfo[] skills = SkillService.Snapshot(session.Skills)
            .Select(s => new SkillInfo(s.SkillType, s.Progress, s.Level))
            .ToArray();
        DoorInfo[] doors = _doorManager.AllPlacements
            .Select(p => new DoorInfo(
                p.DoorId,
                p.Position.X,
                p.Position.Y,
                _doorManager.IsUnlocked(p.DoorId) ? string.Empty : "locked"))
            .ToArray();
        return new WorldSnapshot(
            self,
            nearby,
            nearbyCreatures,
            nearbyNpcs,
            session.Health,
            session.MaxHealth,
            session.Experience,
            session.Level,
            skills,
            session.MaxCarryWeight,
            currentCarryWeight,
            doors,
            nearbyGroundItems);
    }

    public async Task MoveRequested(string directionString)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        Direction? direction = DirectionExtensions.TryParse(directionString);
        if (direction is null)
        {
            await Clients.Caller.SendAsync("MoveRejected",
                new MoveRejectedEvent($"Unknown direction: '{directionString}'."));
            return;
        }

        MovementResult result = _movementHandler.TryMove(_map, session.Position, direction.Value, session.LastMoveAt);

        if (result.IsSuccess && result.NewPosition is not null && _doorManager.Blocks(result.NewPosition.Value))
        {
            await Clients.Caller.SendAsync("MoveRejected",
                new MoveRejectedEvent("There is a door blocking your way."));
            return;
        }

        if (!result.IsSuccess || result.NewPosition is null)
        {
            await Clients.Caller.SendAsync("MoveRejected",
                new MoveRejectedEvent(result.Reason ?? "Move rejected."));
            return;
        }

        Position oldPosition = session.Position;
        Position newPosition = result.NewPosition.Value;
        session.Position = newPosition;
        session.Direction = direction.Value;
        session.LastMoveAt = _clock.UtcNow;
        _sessionStore.MarkDirty(Context.ConnectionId);

        await Clients.Caller.SendAsync("PlayerMoved",
            new PlayerMovedEvent(session.PlayerId, newPosition.X, newPosition.Y, direction.Value.ToString()));

        HandleInterestAreaTransition(session, oldPosition, newPosition);

        OtherPlayerMovedEvent moveEvent = new(session.PlayerId, newPosition.X, newPosition.Y, direction.Value.ToString());
        SendToNearbyExceptSelf(session, "OtherPlayerMoved", moveEvent);
        await Task.CompletedTask;
    }

    public async Task AttackRequested(string creatureId)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        if (!session.IsAlive)
        {
            await Clients.Caller.SendAsync("AttackRejected",
                new AttackRejectedEvent("You are defeated."));
            return;
        }

        WorldPlayer attacker = new WorldPlayer(
            session.PlayerId,
            session.Position,
            session.Health,
            session.MaxHealth,
            session.Attack,
            session.Defense,
            session.IsAlive,
            session.LastAttackAt,
            session.MaxCarryWeight,
            session.Skills);

        PlayerAttackOutcome outcome = _gameWorld.PlayerAttack(attacker, creatureId);
        AttackResult result = outcome.Attack;

        if (!result.IsSuccess)
        {
            await Clients.Caller.SendAsync("AttackRejected",
                new AttackRejectedEvent(result.Reason ?? "Attack rejected."));
            return;
        }

        session.LastAttackAt = _clock.UtcNow;
        _sessionStore.MarkDirty(Context.ConnectionId);

        CreatureInstance? creature = _gameWorld.GetCreature(creatureId);
        if (creature is not null)
        {
            CreatureDamagedEvent damagedEvent = new(creatureId, result.Damage, result.CreatureRemainingHealth);
            SendToNearbyIncludingSelf(session, "CreatureDamaged", damagedEvent);
        }

        SkillType? weaponSkill = ResolveWeaponSkill(session);
        if (weaponSkill is not null)
        {
            SkillProgressDelta weaponDelta = SkillService.ApplyProgress(
                session.Skills, weaponSkill.Value, SkillService.AttackProgressOnHit);
            if (weaponDelta.Changed)
            {
                _sessionStore.MarkDirty(Context.ConnectionId);
                await Clients.Caller.SendAsync("SkillProgress",
                    new SkillProgressEvent(
                        weaponDelta.Skill.ToString(),
                        weaponDelta.Progress,
                        weaponDelta.Level,
                        weaponDelta.LevelsGained));
            }
        }

        if (result.CreatureKilled)
        {
            CreatureDiedEvent diedEvent = new(creatureId, session.PlayerId);
            SendToNearbyIncludingSelf(session, "CreatureDied", diedEvent);

            if (result.ExperienceGained > 0)
            {
                session.Experience += result.ExperienceGained;
                int previousLevel = session.Level;
                int newLevel = ExperienceTable.LevelForTotalExperience(session.Experience);
                if (newLevel != previousLevel)
                {
                    LevelUpResult levelResult = session.ApplyLevelUp(newLevel);
                    if (levelResult.Changed)
                    {
                        await Clients.Caller.SendAsync("LevelUp",
                            new LevelUpEvent(
                                levelResult.NewLevel,
                                levelResult.MaxHealth,
                                levelResult.Attack,
                                levelResult.Defense,
                                levelResult.MaxCarryWeight,
                                levelResult.Health));
                        await Clients.Caller.SendAsync("PlayerHealthChanged",
                            new PlayerHealthChangedEvent(levelResult.Health, levelResult.MaxHealth));
                    }
                }
                _sessionStore.MarkDirty(Context.ConnectionId);
                int totalForLevel = ExperienceTable.RequiredExperienceFor(newLevel);
                await Clients.Caller.SendAsync("ExperienceGained",
                    new ExperienceGainedEvent(result.ExperienceGained, session.Experience, session.Level, totalForLevel));
            }

            if (outcome.CreatedCorpse is not null)
            {
                Corpse corpse = outcome.CreatedCorpse;
                CorpseItemInfo[] items = BuildCorpseItemInfos(corpse);
                CorpseCreatedEvent corpseEvent = new(corpse.Id, corpse.Position.X, corpse.Position.Y, corpse.CreatureName, items);
                SendToNearbyIncludingSelf(session, "CorpseCreated", corpseEvent);
            }
        }

        await Task.CompletedTask;
    }

    public async Task SendChatMessage(string text)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        string sanitized = ChatSanitizer.Sanitize(text, _chatMaxLength);
        if (!ChatSanitizer.IsValid(sanitized))
        {
            await Clients.Caller.SendAsync("ChatRejected",
                new ChatRejectedEvent("Message is empty."));
            return;
        }

        if (!_chatRateLimiter.CanSend(session.LastChatAt))
        {
            await Clients.Caller.SendAsync("ChatRejected",
                new ChatRejectedEvent("You are sending messages too quickly."));
            return;
        }

        session.LastChatAt = _clock.UtcNow;

        ChatMessageEvent chatEvent = new(session.PlayerId, session.DisplayName, session.ColorHex, sanitized);
        SendToNearbyIncludingSelf(session, "ChatMessage", chatEvent);
        await Task.CompletedTask;
    }

    public async Task<CorpseInfo?> OpenCorpse(string corpseId)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return null;
        }

        Corpse? corpse = _gameWorld.GetCorpse(corpseId);
        if (corpse is null)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("Corpse does not exist."));
            return null;
        }

        int distance = ChebyshevDistance(session.Position, corpse.Position);
        if (distance > 1)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("Corpse is too far away."));
            return null;
        }

        CorpseItemInfo[] items = BuildCorpseItemInfos(corpse);
        return new CorpseInfo(corpse.Id, corpse.Position.X, corpse.Position.Y, corpse.CreatureName, items);
    }

    public async Task PickUpItem(string corpseId, int slotIndex)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        Corpse? corpse = _gameWorld.GetCorpse(corpseId);
        if (corpse is null)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("Corpse does not exist."));
            return;
        }

        int distance = ChebyshevDistance(session.Position, corpse.Position);
        if (distance > 1)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("Corpse is too far away."));
            return;
        }

        ItemStack? preview = corpse.Items.GetSlot(slotIndex);
        if (preview is null)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("Slot is empty."));
            return;
        }

        int currentWeight = CarryWeight.CalculateInventoryWeight(session.Inventory, _itemDefinitions);
        int additionalWeight = CarryWeight.AdditionalWeightFor(_itemDefinitions, preview.ItemId, preview.Quantity);
        if (currentWeight + additionalWeight > session.MaxCarryWeight)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("You are too heavily loaded to pick that up."));
            return;
        }

        CorpsePickupResult pickupResult = _gameWorld.PickUpFromCorpse(corpseId, slotIndex, session.Inventory);

        if (!pickupResult.IsSuccess)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent(pickupResult.Reason ?? "Cannot pick up item."));
            return;
        }

        string itemName = GetItemName(pickupResult.ItemId!);
        ItemPickedUpEvent pickupEvent = new(corpseId, slotIndex, pickupResult.ItemId!, itemName, pickupResult.Quantity, pickupResult.CorpseEmptied);
        SendToNearbyIncludingSelf(session, "ItemPickedUp", pickupEvent);

        _sessionStore.MarkDirty(Context.ConnectionId);

        var questUpdates = new List<QuestProgressUpdate>();
        foreach (QuestDefinition def in _questService.Definitions)
        {
            IReadOnlyDictionary<string, int> quantities = BuildOwnedQuantities(session, def);
            QuestProgressUpdate? update = _questService.UpdateProgressFromInventory(session.Quests, def.Id, quantities);
            if (update is not null)
            {
                questUpdates.Add(update);
            }
        }

        if (questUpdates.Count > 0)
        {
            await EmitQuestUpdatesAsync(session, questUpdates);
        }

        InventorySnapshot snapshot = BuildInventorySnapshot(session);
        await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(snapshot));
    }

    public async Task DropItem(int backpackSlotIndex, int quantity)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        if (quantity <= 0)
        {
            await Clients.Caller.SendAsync("GroundItemRejected",
                new GroundItemRejectedEvent("Quantity must be positive."));
            return;
        }

        ItemStack? stack = session.Inventory.Backpack.GetSlot(backpackSlotIndex);
        if (stack is null)
        {
            await Clients.Caller.SendAsync("GroundItemRejected",
                new GroundItemRejectedEvent("Slot is empty."));
            return;
        }

        if (!_itemDefinitions.TryGetValue(stack.ItemId, out ItemDefinition? def))
        {
            await Clients.Caller.SendAsync("GroundItemRejected",
                new GroundItemRejectedEvent("Unknown item."));
            return;
        }

        if (!def.IsDroppable)
        {
            await Clients.Caller.SendAsync("GroundItemRejected",
                new GroundItemRejectedEvent("That item cannot be dropped."));
            return;
        }

        if (stack.Quantity < quantity)
        {
            await Clients.Caller.SendAsync("GroundItemRejected",
                new GroundItemRejectedEvent("You do not have that many."));
            return;
        }

        Position dropPosition = session.Position;
        if (!_map.IsWalkable(dropPosition.X, dropPosition.Y))
        {
            await Clients.Caller.SendAsync("GroundItemRejected",
                new GroundItemRejectedEvent("You cannot drop items here."));
            return;
        }

        InventoryResult removeResult = session.Inventory.RemoveItemQuantity(stack.ItemId, quantity);
        if (!removeResult.Success)
        {
            await Clients.Caller.SendAsync("GroundItemRejected",
                new GroundItemRejectedEvent(removeResult.Message ?? "Cannot drop item."));
            return;
        }

        GroundItem groundItem = _groundItemManager.Create(
            stack.ItemId, quantity, dropPosition, session.PlayerId, _clock.UtcNow);

        _sessionStore.MarkDirty(Context.ConnectionId);

        GroundItemCreatedEvent createdEvent = new(
            groundItem.Id,
            groundItem.ItemId,
            def.Name,
            groundItem.Quantity,
            groundItem.Position.X,
            groundItem.Position.Y);
        SendToNearbyIncludingSelf(session, "GroundItemCreated", createdEvent);

        InventorySnapshot inventorySnapshot = BuildInventorySnapshot(session);
        await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(inventorySnapshot));
    }

    public async Task PickUpGroundItem(string groundItemId)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        GroundItem? ground = _groundItemManager.Get(groundItemId);
        if (ground is null)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("There is nothing there."));
            return;
        }

        if (ChebyshevDistance(session.Position, ground.Position) > 1)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("That item is too far away."));
            return;
        }

        int currentWeight = CarryWeight.CalculateInventoryWeight(session.Inventory, _itemDefinitions);
        int additionalWeight = CarryWeight.AdditionalWeightFor(_itemDefinitions, ground.ItemId, ground.Quantity);
        if (currentWeight + additionalWeight > session.MaxCarryWeight)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("You are too heavily loaded to pick that up."));
            return;
        }

        InventoryResult addResult = session.Inventory.PickUpItem(ground.ItemId, ground.Quantity);
        if (!addResult.Success)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent(addResult.Message ?? "Your backpack is full."));
            return;
        }

        if (!_groundItemManager.Remove(ground.Id))
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("That item is no longer available."));
            return;
        }

        _sessionStore.MarkDirty(Context.ConnectionId);

        SendToNearbyIncludingSelf(session, "GroundItemRemoved", new GroundItemRemovedEvent(ground.Id));

        var questUpdates = new List<QuestProgressUpdate>();
        foreach (QuestDefinition def in _questService.Definitions)
        {
            IReadOnlyDictionary<string, int> quantities = BuildOwnedQuantities(session, def);
            QuestProgressUpdate? update = _questService.UpdateProgressFromInventory(session.Quests, def.Id, quantities);
            if (update is not null)
            {
                questUpdates.Add(update);
            }
        }

        if (questUpdates.Count > 0)
        {
            await EmitQuestUpdatesAsync(session, questUpdates);
        }

        InventorySnapshot snapshot = BuildInventorySnapshot(session);
        await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(snapshot));
    }

    public async Task<BankSnapshotEvent?> OpenBank()
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return null;
        }

        if (session.ActiveNpcId is null)
        {
            await Clients.Caller.SendAsync("BankRejected",
                new BankRejectedEvent("Approach a banker first."));
            return null;
        }

        NpcInstance? npc = _npcManager.Get(session.ActiveNpcId);
        if (npc is null
            || !string.Equals(npc.Definition.Id, "banker", StringComparison.OrdinalIgnoreCase)
            || ChebyshevDistance(session.Position, npc.Position) > NpcInteractionRadius)
        {
            await Clients.Caller.SendAsync("BankRejected",
                new BankRejectedEvent("You need to be next to the banker."));
            return null;
        }

        Container bank = _bankService.GetOrCreate(session.CharacterId);
        BankSlotInfo[] slots = BuildBankSlotInfos(bank);
        return new BankSnapshotEvent(bank.Capacity, slots, ComputeWalletCopper(bank));
    }

    public async Task DepositItemToBank(int backpackSlotIndex, int quantity)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        if (quantity <= 0)
        {
            await Clients.Caller.SendAsync("BankRejected",
                new BankRejectedEvent("Quantity must be positive."));
            return;
        }

        ItemStack? stack = session.Inventory.Backpack.GetSlot(backpackSlotIndex);
        if (stack is null)
        {
            await Clients.Caller.SendAsync("BankRejected",
                new BankRejectedEvent("Slot is empty."));
            return;
        }

        if (stack.Quantity < quantity)
        {
            await Clients.Caller.SendAsync("BankRejected",
                new BankRejectedEvent("You do not have that many."));
            return;
        }

        InventoryResult removeResult = session.Inventory.RemoveItemQuantity(stack.ItemId, quantity);
        if (!removeResult.Success)
        {
            await Clients.Caller.SendAsync("BankRejected",
                new BankRejectedEvent(removeResult.Message ?? "Cannot remove item."));
            return;
        }

        InventoryResult depositResult = _bankService.Deposit(session.CharacterId, stack.ItemId, quantity);
        if (!depositResult.Success)
        {
            session.Inventory.PickUpItem(stack.ItemId, quantity);
            await Clients.Caller.SendAsync("BankRejected",
                new BankRejectedEvent(depositResult.Message ?? "Bank deposit failed."));
            return;
        }

        _sessionStore.MarkDirty(Context.ConnectionId);
        await PersistBankAsync(session.CharacterId);

        Container bank = _bankService.Get(session.CharacterId)!;
        await Clients.Caller.SendAsync("BankUpdated",
            new BankUpdatedEvent(BuildBankSlotInfos(bank), ComputeWalletCopper(bank)));
        InventorySnapshot snapshot = BuildInventorySnapshot(session);
        await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(snapshot));
    }

    public async Task WithdrawItemFromBank(int bankSlotIndex, int quantity)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        if (quantity <= 0)
        {
            await Clients.Caller.SendAsync("BankRejected",
                new BankRejectedEvent("Quantity must be positive."));
            return;
        }

        InventoryResult removeResult = _bankService.WithdrawFromSlot(session.CharacterId, bankSlotIndex, quantity);
        if (!removeResult.Success)
        {
            await Clients.Caller.SendAsync("BankRejected",
                new BankRejectedEvent(removeResult.Message ?? "Cannot withdraw."));
            return;
        }

        Container? bank = _bankService.Get(session.CharacterId);
        string itemId = bankSlotIndex >= 0 && bank is not null && bankSlotIndex < bank.Capacity
            ? (bank.GetSlot(bankSlotIndex)?.ItemId ?? Coin.Copper)
            : Coin.Copper;

        if (bank is not null)
        {
            ItemStack? slot = bank.GetSlot(bankSlotIndex);
            if (slot is not null)
            {
                itemId = slot.ItemId;
            }
        }

        InventoryResult addResult = session.Inventory.PickUpItem(itemId, quantity);
        if (!addResult.Success)
        {
            _bankService.Deposit(session.CharacterId, itemId, quantity);
            await Clients.Caller.SendAsync("BankRejected",
                new BankRejectedEvent(addResult.Message ?? "Backpack full."));
            return;
        }

        _sessionStore.MarkDirty(Context.ConnectionId);
        await PersistBankAsync(session.CharacterId);

        Container updatedBank = _bankService.Get(session.CharacterId)!;
        await Clients.Caller.SendAsync("BankUpdated",
            new BankUpdatedEvent(BuildBankSlotInfos(updatedBank), ComputeWalletCopper(updatedBank)));
        InventorySnapshot snapshot = BuildInventorySnapshot(session);
        await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(snapshot));
    }

    private async Task SendBankSnapshotAsync(GuestSession session)
    {
        Container bank = _bankService.GetOrCreate(session.CharacterId);
        BankSlotInfo[] slots = BuildBankSlotInfos(bank);
        await Clients.Caller.SendAsync("BankSnapshot",
            new BankSnapshotEvent(bank.Capacity, slots, ComputeWalletCopper(bank)));
    }

    private async Task PersistBankAsync(Guid characterId)
    {
        Container? bank = _bankService.Get(characterId);
        if (bank is null)
        {
            return;
        }

        try
        {
            using IServiceScope scope = _serviceProvider.CreateScope();
            IBankRepository repo = scope.ServiceProvider.GetRequiredService<IBankRepository>();
            BankStorage storage = new()
            {
                CharacterId = characterId,
                SlotsJson = BankStorageSerializer.Serialize(bank),
                Capacity = bank.Capacity,
                LastSavedAt = _clock.UtcNow,
            };
            await repo.SaveAsync(storage);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to persist bank for character {CharacterId}.", characterId);
        }
    }

    private BankSlotInfo[] BuildBankSlotInfos(Container bank)
    {
        var slots = new List<BankSlotInfo>();
        var all = bank.GetAllSlots();
        for (int i = 0; i < all.Count; i++)
        {
            ItemStack? stack = all[i];
            if (stack is not null)
            {
                slots.Add(new BankSlotInfo(stack.ItemId, stack.Quantity, i));
            }
        }
        return slots.ToArray();
    }

    private static int ComputeWalletCopper(Container bank)
    {
        int total = 0;
        foreach (ItemStack? stack in bank.GetAllSlots())
        {
            if (stack is null)
            {
                continue;
            }
            int unit = Coin.ValueInCopper(stack.ItemId);
            if (unit <= 0)
            {
                continue;
            }
            total += unit * stack.Quantity;
        }
        return total;
    }

    public async Task EquipItem(int backpackSlotIndex)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        InventoryResult result = session.Inventory.EquipItem(backpackSlotIndex);
        if (!result.Success)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent(result.Message ?? "Cannot equip item."));
            return;
        }

        _sessionStore.MarkDirty(Context.ConnectionId);

        InventorySnapshot snapshot = BuildInventorySnapshot(session);
        await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(snapshot));
    }

    public async Task UnequipItem(string equipmentSlotName)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        if (!Enum.TryParse<EquipmentSlot>(equipmentSlotName, ignoreCase: true, out EquipmentSlot slot))
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent($"Unknown equipment slot: {equipmentSlotName}"));
            return;
        }

        InventoryResult result = session.Inventory.UnequipItem(slot);
        if (!result.Success)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent(result.Message ?? "Cannot unequip item."));
            return;
        }

        _sessionStore.MarkDirty(Context.ConnectionId);

        InventorySnapshot snapshot = BuildInventorySnapshot(session);
        await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(snapshot));
    }

    public async Task SplitStack(int fromSlot, int quantity, int toSlot)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        InventoryResult result = session.Inventory.SplitStackInBackpack(fromSlot, quantity, toSlot);
        if (!result.Success)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent(result.Message ?? "Cannot split stack."));
            return;
        }

        _sessionStore.MarkDirty(Context.ConnectionId);

        InventorySnapshot snapshot = BuildInventorySnapshot(session);
        await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(snapshot));
    }

    public async Task UseItem(int backpackSlotIndex)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        ItemStack? stack = session.Inventory.Backpack.GetSlot(backpackSlotIndex);
        if (stack is null)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("Slot is empty."));
            return;
        }

        if (!_itemDefinitions.TryGetValue(stack.ItemId, out ItemDefinition? def))
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("Unknown item."));
            return;
        }

        if (def.Category != ItemCategory.Consumable)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("This item cannot be consumed."));
            return;
        }

        if (session.Health >= session.MaxHealth)
        {
            await Clients.Caller.SendAsync("InventoryRejected",
                new InventoryRejectedEvent("Health is already full."));
            return;
        }

        int healAmount = 20;
        session.Health = Math.Min(session.MaxHealth, session.Health + healAmount);
        session.Inventory.Backpack.RemoveFromSlot(backpackSlotIndex, 1);
        _sessionStore.MarkDirty(Context.ConnectionId);

        await Clients.Caller.SendAsync("PlayerHealthChanged",
            new PlayerHealthChangedEvent(session.Health, session.MaxHealth));

        InventorySnapshot snapshot = BuildInventorySnapshot(session);
        await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(snapshot));
    }

    public InventorySnapshot GetInventory()
    {
        GuestSession? session = TryGetSession();
        if (session is null)
        {
            return BuildEmptyInventorySnapshot();
        }

        return BuildInventorySnapshot(session);
    }

    public async Task InteractWithNpc(string npcId)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(npcId))
        {
            await Clients.Caller.SendAsync("NpcRejected",
                new ShopRejectedEvent(npcId ?? string.Empty, "Unknown NPC."));
            return;
        }

        NpcInstance? npc = _npcManager.Get(npcId);
        if (npc is null)
        {
            await Clients.Caller.SendAsync("NpcRejected",
                new ShopRejectedEvent(npcId, "There is no one by that name nearby."));
            return;
        }

        if (ChebyshevDistance(session.Position, npc.Position) > NpcInteractionRadius)
        {
            await Clients.Caller.SendAsync("NpcRejected",
                new ShopRejectedEvent(npcId, "You need to be closer to talk."));
            return;
        }

        session.ActiveNpcId = npc.Id;
        session.ActiveShopId = null;

        DialogueResponse greeting = _dialogueEngine.Greet(npc);
        await Clients.Caller.SendAsync("DialogueResponse",
            new DialogueResponseEvent(
                npc.Id,
                new DialogueLine(greeting.NpcName ?? npc.Definition.Name, greeting.Text, "greet", null, null)));
    }

    public async Task SayToNpc(string npcId, string keyword)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(npcId))
        {
            await Clients.Caller.SendAsync("NpcRejected",
                new ShopRejectedEvent(npcId ?? string.Empty, "Unknown NPC."));
            return;
        }

        NpcInstance? npc = _npcManager.Get(npcId);
        if (npc is null)
        {
            await Clients.Caller.SendAsync("NpcRejected",
                new ShopRejectedEvent(npcId, "There is no one by that name nearby."));
            return;
        }

        if (session.ActiveNpcId != npc.Id)
        {
            await Clients.Caller.SendAsync("NpcRejected",
                new ShopRejectedEvent(npcId, "Say 'hi' to start a conversation."));
            return;
        }

        if (ChebyshevDistance(session.Position, npc.Position) > NpcInteractionRadius)
        {
            session.ActiveNpcId = null;
            session.ActiveShopId = null;
            await Clients.Caller.SendAsync("NpcRejected",
                new ShopRejectedEvent(npcId, "You walked away mid-conversation."));
            return;
        }

        DialogueResponse response = _dialogueEngine.Say(
            npc,
            keyword,
            BuildQuestContext(session),
            _doorManager,
            session.Quests);
        string action = response.Action switch
        {
            DialogueAction.OpenShop => "openShop",
            DialogueAction.Heal => "heal",
            DialogueAction.Farewell => "farewell",
            DialogueAction.AcceptQuest => "acceptQuest",
            DialogueAction.TurnInQuest => "turnInQuest",
            DialogueAction.OpenBank => "openBank",
            DialogueAction.ConvertCoins => "convertCoins",
            _ => "say",
        };

        await Clients.Caller.SendAsync("DialogueResponse",
            new DialogueResponseEvent(
                npc.Id,
                new DialogueLine(response.NpcName ?? npc.Definition.Name, response.Text, action, null, response.QuestId)));

        if (response.Action == DialogueAction.AcceptQuest && response.QuestId is not null)
        {
            await ProcessQuestAcceptAsync(session, response.QuestId);
        }
        else if (response.Action == DialogueAction.TurnInQuest && response.QuestId is not null)
        {
            await ProcessQuestTurnInAsync(session, response.QuestId, npc);
        }

        if (response.Action == DialogueAction.OpenShop && npc.Definition.ShopId is not null)
        {
            session.ActiveShopId = npc.Definition.ShopId;
            IReadOnlyList<ShopItemInfo> catalog = _shopService.GetCatalog(npc.Definition.ShopId);
            ShopItemInfoContract[] items = catalog
                .Select(BuildShopItemInfo)
                .ToArray();
            await Clients.Caller.SendAsync("ShopOpened",
                new ShopOpenedEvent(npc.Id, npc.Definition.ShopId, items));
        }
        else if (response.Action == DialogueAction.Heal)
        {
            ShopResult result = _shopService.Heal(session.Inventory, session.Health, session.MaxHealth,
                out int newHealth, out int cost);

            if (!result.Success)
            {
                await Clients.Caller.SendAsync("ShopRejected",
                    new ShopRejectedEvent(npc.Id, result.Message ?? "Healing failed."));
                return;
            }

            session.Health = newHealth;
            _sessionStore.MarkDirty(Context.ConnectionId);

            await Clients.Caller.SendAsync("HealthChanged",
                new HealthChangedEvent(session.Health, session.MaxHealth, cost, npc.Definition.Name));

            InventorySnapshot snapshot = BuildInventorySnapshot(session);
            await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(snapshot));
        }
        else if (response.Action == DialogueAction.OpenBank)
        {
            await SendBankSnapshotAsync(session);
        }
        else if (response.Action == DialogueAction.ConvertCoins)
        {
            int promotions = session.Inventory.ConsolidateCoins();
            _sessionStore.MarkDirty(Context.ConnectionId);
            await Clients.Caller.SendAsync("DialogueResponse",
                new DialogueResponseEvent(
                    npc.Id,
                    new DialogueLine(
                        npc.Definition.Name,
                        promotions > 0
                            ? $"Consolidated {promotions} coin stack(s) into higher denominations."
                            : "Nothing to consolidate.",
                        "say",
                        null,
                        null)));
            InventorySnapshot snapshot = BuildInventorySnapshot(session);
            await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(snapshot));
        }
    }

    public async Task BuyFromNpc(string npcId, string itemId, int quantity)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(npcId))
        {
            await Clients.Caller.SendAsync("ShopRejected",
                new ShopRejectedEvent(npcId ?? string.Empty, "Unknown NPC."));
            return;
        }

        NpcInstance? npc = _npcManager.Get(npcId);
        if (npc is null || npc.Definition.ShopId is null)
        {
            await Clients.Caller.SendAsync("ShopRejected",
                new ShopRejectedEvent(npcId, "I have nothing to sell."));
            return;
        }

        if (session.ActiveNpcId != npc.Id || session.ActiveShopId != npc.Definition.ShopId)
        {
            await Clients.Caller.SendAsync("ShopRejected",
                new ShopRejectedEvent(npcId, "Browse my shop first by saying 'shop'."));
            return;
        }

        if (ChebyshevDistance(session.Position, npc.Position) > NpcInteractionRadius)
        {
            session.ActiveShopId = null;
            await Clients.Caller.SendAsync("ShopRejected",
                new ShopRejectedEvent(npcId, "You walked away mid-transaction."));
            return;
        }

        if (quantity <= 0)
        {
            quantity = 1;
        }

        ShopResult result = _shopService.Buy(npc.Definition.ShopId, itemId, quantity, session.Inventory);
        if (!result.Success)
        {
            await Clients.Caller.SendAsync("ShopRejected",
                new ShopRejectedEvent(npcId, result.Message ?? "Purchase failed."));
            return;
        }

        string itemName = GetItemName(itemId);
        await Clients.Caller.SendAsync("PurchaseResult",
            new PurchaseResultEvent(npcId, itemId, itemName, quantity, result.PriceCharged ?? 0, 0,
                $"Purchased {quantity}x {itemName} for {result.PriceCharged} copper coins."));

        _sessionStore.MarkDirty(Context.ConnectionId);

        InventorySnapshot snapshot = BuildInventorySnapshot(session);
        await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(snapshot));
    }

    public async Task SellToNpc(string npcId, string itemId, int quantity)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(npcId))
        {
            await Clients.Caller.SendAsync("ShopRejected",
                new ShopRejectedEvent(npcId ?? string.Empty, "Unknown NPC."));
            return;
        }

        NpcInstance? npc = _npcManager.Get(npcId);
        if (npc is null || npc.Definition.ShopId is null)
        {
            await Clients.Caller.SendAsync("ShopRejected",
                new ShopRejectedEvent(npcId, "I do not buy anything."));
            return;
        }

        if (session.ActiveNpcId != npc.Id || session.ActiveShopId != npc.Definition.ShopId)
        {
            await Clients.Caller.SendAsync("ShopRejected",
                new ShopRejectedEvent(npcId, "Browse my shop first by saying 'shop'."));
            return;
        }

        if (ChebyshevDistance(session.Position, npc.Position) > NpcInteractionRadius)
        {
            session.ActiveShopId = null;
            await Clients.Caller.SendAsync("ShopRejected",
                new ShopRejectedEvent(npcId, "You walked away mid-transaction."));
            return;
        }

        if (quantity <= 0)
        {
            quantity = 1;
        }

        ShopResult result = _shopService.Sell(itemId, quantity, session.Inventory);
        if (!result.Success)
        {
            await Clients.Caller.SendAsync("ShopRejected",
                new ShopRejectedEvent(npcId, result.Message ?? "Sale failed."));
            return;
        }

        string itemName = GetItemName(itemId);
        await Clients.Caller.SendAsync("PurchaseResult",
            new PurchaseResultEvent(npcId, itemId, itemName, quantity, 0, result.PricePaid ?? 0,
                $"Sold {quantity}x {itemName} for {result.PricePaid} copper coins."));

        _sessionStore.MarkDirty(Context.ConnectionId);

        InventorySnapshot snapshot = BuildInventorySnapshot(session);
        await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(snapshot));
    }

    public async Task EndNpcConversation(string npcId)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(npcId) || session.ActiveNpcId != npcId)
        {
            return;
        }

        session.ActiveNpcId = null;
        session.ActiveShopId = null;

        await Clients.Caller.SendAsync("ShopClosed", new ShopClosedEvent(npcId));
    }

    public async Task AcceptQuest(string questId)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(questId))
        {
            await Clients.Caller.SendAsync("QuestRejected", new QuestRejectedEvent("Unknown quest."));
            return;
        }

        QuestDefinition? def = _questService.Get(questId);
        if (def is null)
        {
            await Clients.Caller.SendAsync("QuestRejected", new QuestRejectedEvent("Unknown quest."));
            return;
        }

        // FASE 9.2: also require being near the giver when accepting from
        // outside the dialogue flow (e.g. the "Available" tab in the quest
        // log). The dialogue flow already gates on being inside the
        // conversation; this is the new path's equivalent.
        NpcInstance? giver = _npcManager.Get($"npc-{def.GiverNpcId}");
        if (giver is not null && ChebyshevDistance(session.Position, giver.Position) > NpcInteractionRadius)
        {
            await Clients.Caller.SendAsync("QuestRejected", new QuestRejectedEvent("You need to be closer to the quest giver."));
            return;
        }

        await ProcessQuestAcceptAsync(session, questId);
    }

    public async Task TurnInQuest(string questId)
    {
        if (await RequireSessionAsync() is not GuestSession session)
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(questId))
        {
            await Clients.Caller.SendAsync("QuestRejected", new QuestRejectedEvent("Unknown quest."));
            return;
        }

        QuestDefinition? def = _questService.Get(questId);
        if (def is null)
        {
            await Clients.Caller.SendAsync("QuestRejected", new QuestRejectedEvent("Unknown quest."));
            return;
        }

        NpcInstance? turnInNpc = _npcManager.Get($"npc-{def.TurnInNpcId}");
        if (turnInNpc is not null && ChebyshevDistance(session.Position, turnInNpc.Position) > NpcInteractionRadius)
        {
            await Clients.Caller.SendAsync("QuestRejected", new QuestRejectedEvent("You need to be closer to the quest giver."));
            return;
        }

        await ProcessQuestTurnInAsync(session, questId, turnInNpc);
    }

    public QuestLogSnapshot GetQuestLog(string? nearNpcId = null)
    {
        GuestSession? session = TryGetSession();
        if (session is null)
        {
            return new QuestLogSnapshot(Array.Empty<QuestInfo>(), Array.Empty<QuestInfo>(), null);
        }

        // Only treat the NPC as "near" if the player is within interaction
        // range. Otherwise the Available tab would leak quests from any NPC
        // the player has ever met.
        string? resolvedNpcId = null;
        string? resolvedDefinitionId = null;
        if (!string.IsNullOrWhiteSpace(nearNpcId))
        {
            NpcInstance? npc = _npcManager.Get(nearNpcId);
            if (npc is not null && ChebyshevDistance(session.Position, npc.Position) <= NpcInteractionRadius)
            {
                resolvedNpcId = nearNpcId;
                resolvedDefinitionId = npc.Definition.Id;
            }
        }

        return new QuestLogSnapshot(
            BuildActiveQuestInfos(session),
            BuildAvailableQuestInfos(session, resolvedDefinitionId),
            resolvedNpcId);
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        if (_sessionStore.TryGet(Context.ConnectionId, out GuestSession? session) && session is not null)
        {
            // Always remove the session from the in-memory store first so the
            // character is no longer reported as "active" even if the DB save
            // fails or the connection's CancellationToken is already cancelled.
            _sessionStore.Remove(Context.ConnectionId);
            PlayerLeftEvent leftEvent = new(session.PlayerId);
            SendToNearbyExceptSelf(session, "PlayerLeft", leftEvent);

            await PersistSessionAsync(session);
        }

        await base.OnDisconnectedAsync(exception);
    }

    private async Task PersistSessionAsync(GuestSession session)
    {
        // Use a fresh cancellation token with a short timeout: by the time
        // OnDisconnectedAsync runs, Context.ConnectionAborted is already
        // cancelled, which would abort the very save we are trying to do.
        using CancellationTokenSource cts = new(TimeSpan.FromSeconds(5));
        CancellationToken token = cts.Token;

        try
        {
            Character? character = await _characterService.GetAsync(session.CharacterId, token);
            if (character is null)
            {
                _logger.LogWarning("Character {CharacterId} disappeared while saving on disconnect.", session.CharacterId);
                return;
            }

            session.WriteTo(character);
            await _characterService.SaveAsync(character, token);
        }
        catch (OperationCanceledException) when (cts.IsCancellationRequested)
        {
            _logger.LogWarning("Timed out saving character {CharacterId} on disconnect.", session.CharacterId);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to persist character {CharacterId} on disconnect.", session.CharacterId);
        }
    }

    private string? ResolveAccessToken()
    {
        HttpContext? http = Context.GetHttpContext();
        if (http is not null)
        {
            if (http.Request.Query.TryGetValue(AccessTokenQueryKey, out Microsoft.Extensions.Primitives.StringValues values))
            {
                string? token = values.FirstOrDefault();
                if (!string.IsNullOrEmpty(token))
                {
                    return token;
                }
            }
        }

        return Context.GetHttpContext()?.Request.Headers.Authorization.FirstOrDefault()?.Replace("Bearer ", string.Empty);
    }

    private async Task<Guid?> GetAuthenticatedAccountIdAsync()
    {
        if (Context.Items.TryGetValue("AccountId", out object? value) && value is Guid accountId)
        {
            return accountId;
        }

        string? token = ResolveAccessToken();
        if (token is null)
        {
            return null;
        }

        Account? account = await _authService.ValidateTokenAsync(token, Context.ConnectionAborted);
        return account?.Id;
    }

    private async Task<GuestSession?> RequireSessionAsync()
    {
        if (_sessionStore.TryGet(Context.ConnectionId, out GuestSession? session) && session is not null)
        {
            return session;
        }

        Guid? accountId = await GetAuthenticatedAccountIdAsync();
        if (accountId is null)
        {
            await Clients.Caller.SendAsync("AuthRejected", new ErrorResponse("Not authenticated."));
            return null;
        }

        await Clients.Caller.SendAsync("SessionRequired", new ErrorResponse("Call EnterWorld first."));
        return null;
    }

    private GuestSession? TryGetSession()
    {
        return _sessionStore.TryGet(Context.ConnectionId, out GuestSession? session) ? session : null;
    }

    private PlayerInfo ToPlayerInfo(GuestSession session)
    {
        return new PlayerInfo(session.PlayerId, session.DisplayName, session.ColorHex,
            session.Position.X, session.Position.Y, session.Direction.ToString());
    }

    private PlayerInfo[] GetNearbyPlayerInfos(GuestSession source)
    {
        List<PlayerInfo> nearby = new();
        foreach (var (connId, other) in _sessionStore.GetAllWithConnectionIds())
        {
            if (other.PlayerId == source.PlayerId)
            {
                continue;
            }

            if (InterestArea.IsInRange(source.Position, other.Position, _interestRadius))
            {
                nearby.Add(ToPlayerInfo(other));
            }
        }
        return nearby.ToArray();
    }

    private CreatureInfo[] GetNearbyCreatureInfos(GuestSession source)
    {
        IReadOnlyList<CreatureInstance> creatures = _gameWorld.GetCreaturesInRange(source.Position, _interestRadius);
        return creatures
            .Select(c => new CreatureInfo(c.Id, c.Definition.Id, c.Definition.Name, c.Position.X, c.Position.Y, c.Health, c.Definition.MaxHealth, c.Direction.ToString()))
            .ToArray();
    }

    private NpcInfo[] GetNearbyNpcInfos(GuestSession source)
    {
        IReadOnlyList<NpcInstance> npcs = _npcManager.GetInRange(source.Position, _interestRadius);
        return npcs
            .Select(n => new NpcInfo(n.Id, n.Definition.Name, n.Definition.Color, n.Position.X, n.Position.Y))
            .ToArray();
    }

    private GroundItemInfo[] GetNearbyGroundItemInfos(GuestSession source)
    {
        IReadOnlyList<GroundItem> items = _groundItemManager.GetInRange(source.Position, _interestRadius);
        return items
            .Select(i => new GroundItemInfo(
                i.Id,
                i.ItemId,
                GetItemName(i.ItemId),
                i.Quantity,
                i.Position.X,
                i.Position.Y))
            .ToArray();
    }

    private GroundItemCreatedEvent BuildGroundItemCreatedEvent(GroundItem item)
    {
        return new GroundItemCreatedEvent(
            item.Id,
            item.ItemId,
            GetItemName(item.ItemId),
            item.Quantity,
            item.Position.X,
            item.Position.Y);
    }

    private static ShopItemInfoContract BuildShopItemInfo(ShopItemInfo info)
    {
        return new ShopItemInfoContract(
            info.ItemId,
            info.Name,
            info.BuyPrice,
            info.SellPrice,
            info.Category,
            info.EquipmentSlot,
            info.Stackable,
            info.MaxStack);
    }

    private List<string> GetNearbyConnectionIds(GuestSession source)
    {
        List<string> connectionIds = new();
        foreach (var (connId, other) in _sessionStore.GetAllWithConnectionIds())
        {
            if (other.PlayerId == source.PlayerId)
            {
                continue;
            }

            if (InterestArea.IsInRange(source.Position, other.Position, _interestRadius))
            {
                connectionIds.Add(connId);
            }
        }
        return connectionIds;
    }

    private void HandleInterestAreaTransition(GuestSession session, Position oldPosition, Position newPosition)
    {
        PlayerInfo selfInfo = ToPlayerInfo(session);

        foreach (var (connId, other) in _sessionStore.GetAllWithConnectionIds())
        {
            if (other.PlayerId == session.PlayerId)
            {
                continue;
            }

            bool wasInRange = InterestArea.IsInRange(oldPosition, other.Position, _interestRadius);
            bool isInRange = InterestArea.IsInRange(newPosition, other.Position, _interestRadius);

            if (!wasInRange && isInRange)
            {
                Clients.Client(connId).SendAsync("PlayerEntered", selfInfo);
                Clients.Caller.SendAsync("PlayerEntered", ToPlayerInfo(other));
            }
            else if (wasInRange && !isInRange)
            {
                Clients.Client(connId).SendAsync("PlayerLeft", new PlayerLeftEvent(session.PlayerId));
                Clients.Caller.SendAsync("PlayerLeft", new PlayerLeftEvent(other.PlayerId));
            }
        }

        HandleGroundItemTransition(session, oldPosition, newPosition);
    }

    private void HandleGroundItemTransition(GuestSession session, Position oldPosition, Position newPosition)
    {
        IReadOnlyList<GroundItem> all = _groundItemManager.Snapshot();
        HashSet<string> nowVisible = new();

        foreach (GroundItem item in all)
        {
            bool wasInRange = InterestArea.IsInRange(oldPosition, item.Position, _interestRadius);
            bool isInRange = InterestArea.IsInRange(newPosition, item.Position, _interestRadius);

            if (isInRange)
            {
                nowVisible.Add(item.Id);
                if (!wasInRange)
                {
                    Clients.Caller.SendAsync("GroundItemCreated", BuildGroundItemCreatedEvent(item));
                }
            }
            else if (wasInRange)
            {
                Clients.Caller.SendAsync("GroundItemRemoved", new GroundItemRemovedEvent(item.Id));
            }
        }

        session.VisibleGroundItemIds = nowVisible;
    }

    private void SendToNearbyExceptSelf(GuestSession source, string method, object arg)
    {
        List<string> connectionIds = GetNearbyConnectionIds(source);
        if (connectionIds.Count > 0)
        {
            Clients.Clients(connectionIds).SendAsync(method, arg);
        }
    }

    private void SendToNearbyIncludingSelf(GuestSession source, string method, object arg)
    {
        List<string> connectionIds = GetNearbyConnectionIds(source);
        connectionIds.Add(Context.ConnectionId);
        Clients.Clients(connectionIds).SendAsync(method, arg);
    }

    private CorpseItemInfo[] BuildCorpseItemInfos(Corpse corpse)
    {
        var items = new List<CorpseItemInfo>();
        var slots = corpse.Items.GetAllSlots();
        for (int i = 0; i < slots.Count; i++)
        {
            if (slots[i] is not null)
            {
                ItemStack stack = slots[i]!;
                items.Add(new CorpseItemInfo(
                    stack.ItemId,
                    GetItemName(stack.ItemId),
                    stack.Quantity,
                    i));
            }
        }
        return items.ToArray();
    }

    private string GetItemName(string itemId)
    {
        return _itemDefinitions.TryGetValue(itemId, out ItemDefinition? def) ? def.Name : itemId;
    }

    private InventorySnapshot BuildInventorySnapshot(GuestSession session)
    {
        Inventory inv = session.Inventory;
        int currentWeight = CarryWeight.CalculateInventoryWeight(inv, _itemDefinitions);

        return new InventorySnapshot(
            ToStackInfo(inv.GetEquipment(EquipmentSlot.Head)),
            ToStackInfo(inv.GetEquipment(EquipmentSlot.Armor)),
            ToStackInfo(inv.GetEquipment(EquipmentSlot.Legs)),
            ToStackInfo(inv.GetEquipment(EquipmentSlot.Feet)),
            ToStackInfo(inv.GetEquipment(EquipmentSlot.MainHand)),
            ToStackInfo(inv.GetEquipment(EquipmentSlot.OffHand)),
            ToStackInfo(inv.GetEquipment(EquipmentSlot.Backpack)),
            BuildBackpackItems(inv),
            inv.Backpack.Capacity,
            session.Attack,
            session.Defense,
            currentWeight,
            session.MaxCarryWeight);
    }

    private ItemStackInfo[] BuildBackpackItems(Inventory inv)
    {
        var items = new List<ItemStackInfo>();
        var slots = inv.Backpack.GetAllSlots();
        for (int i = 0; i < slots.Count; i++)
        {
            if (slots[i] is not null)
            {
                items.Add(ToStackInfo(slots[i]!, i)!);
            }
        }
        return items.ToArray();
    }

    private ItemStackInfo? ToStackInfo(ItemStack? stack, int slotIndex = -1)
    {
        if (stack is null)
        {
            return null;
        }

        if (!_itemDefinitions.TryGetValue(stack.ItemId, out ItemDefinition? def))
        {
            return new ItemStackInfo(stack.ItemId, stack.ItemId, stack.Quantity, "Miscellaneous", null, slotIndex);
        }

        return new ItemStackInfo(
            stack.ItemId,
            def.Name,
            stack.Quantity,
            def.Category.ToString(),
            def.EquipmentSlot?.ToString(),
            slotIndex);
    }

    private static InventorySnapshot BuildEmptyInventorySnapshot()
    {
        return new InventorySnapshot(null, null, null, null, null, null, null, [], 0, BaseAttack, BaseDefense, 0, ExperienceTable.BaseCarryWeight);
    }

    private const int BaseAttack = GuestSession.BaseAttack;
    private const int BaseDefense = GuestSession.BaseDefense;

    private static int ChebyshevDistance(Position a, Position b)
    {
        return Math.Max(Math.Abs(a.X - b.X), Math.Abs(a.Y - b.Y));
    }

    private SkillType? ResolveWeaponSkill(GuestSession session)
    {
        ItemStack? mainHand = session.Inventory.GetEquipment(EquipmentSlot.MainHand);
        if (mainHand is null)
        {
            return null;
        }

        if (!_itemDefinitions.TryGetValue(mainHand.ItemId, out ItemDefinition? def))
        {
            return null;
        }

        return def.WeaponSkill;
    }

    private IReadOnlyDictionary<string, int> BuildOwnedQuantities(GuestSession session, QuestDefinition def)
    {
        var quantities = new Dictionary<string, int>();
        foreach (QuestObjectiveDefinition obj in def.Objectives)
        {
            if (obj.Type == QuestObjectiveType.CollectItem)
            {
                quantities[obj.ItemId] = session.Inventory.CountItemQuantity(obj.ItemId);
            }
        }
        return quantities;
    }

    private List<QuestProgressUpdate> BuildQuestContext(GuestSession session)
    {
        var updates = new List<QuestProgressUpdate>();
        foreach (QuestDefinition def in _questService.Definitions)
        {
            QuestProgress? progress = session.Quests.Get(def.Id);
            if (progress is null)
            {
                // Synthesize a NotStarted progress for the dialogue engine
                // so the keyword shortcuts (accept / progress / deliver) can
                // recognise the quest offer. The synthesized entry is not
                // added to the log; the real progress is only created when
                // the player actually accepts.
                progress = new QuestProgress
                {
                    QuestId = def.Id,
                    State = QuestState.NotStarted,
                    Objectives = def.Objectives
                        .Select(o => new QuestObjectiveProgress
                        {
                            ObjectiveId = o.Id,
                            CurrentQuantity = 0,
                            Completed = false,
                        })
                        .ToList(),
                };
            }
            updates.Add(new QuestProgressUpdate
            {
                Progress = progress,
                TurnedIn = false,
                AppliedRewards = Array.Empty<QuestRewardDefinition>(),
                AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
            });
        }
        return updates;
    }

    private async Task ProcessQuestAcceptAsync(GuestSession session, string questId)
    {
        QuestDefinition? def = _questService.Get(questId);
        if (def is null)
        {
            await Clients.Caller.SendAsync("QuestRejected", new QuestRejectedEvent("Unknown quest."));
            return;
        }

        QuestProgressUpdate? update = _questService.Accept(session.Quests, questId, _clock, _doorManager);
        if (update is null)
        {
            string? prereqReason = _questService.GetPrerequisiteReason(def, session.Quests, _doorManager);
            string reason = prereqReason ?? QuestError.AlreadyAccepted;
            await Clients.Caller.SendAsync("QuestRejected", new QuestRejectedEvent(reason));
            return;
        }

        // Re-evaluate inventory to fast-track progress if the player already
        // happens to have the required items in their backpack.
        IReadOnlyDictionary<string, int> quantities = BuildOwnedQuantities(session, def);
        QuestProgressUpdate? refresh = _questService.UpdateProgressFromInventory(session.Quests, questId, quantities);
        if (refresh is not null)
        {
            update = refresh;
        }

        _sessionStore.MarkDirty(Context.ConnectionId);

        QuestInfo? accepted = BuildQuestInfoForActive(session, def);
        if (accepted is not null)
        {
            await Clients.Caller.SendAsync("QuestAccepted", new QuestAcceptedEvent(
                accepted.QuestId,
                accepted.Name,
                accepted.Description,
                accepted.Objectives));
        }
        await SendQuestLogSnapshotAsync(session, nearNpcId: def.GiverNpcId);
    }

    private async Task ProcessQuestTurnInAsync(GuestSession session, string questId, NpcInstance? turnInNpc)
    {
        QuestDefinition? def = _questService.Get(questId);
        if (def is null)
        {
            await Clients.Caller.SendAsync("QuestRejected", new QuestRejectedEvent("Unknown quest."));
            return;
        }

        // Re-evaluate progress in case the player picked up items since the
        // last sync, and inventory is mutated by the conversation flow.
        IReadOnlyDictionary<string, int> quantities = BuildOwnedQuantities(session, def);
        QuestProgressUpdate? refresh = _questService.UpdateProgressFromInventory(session.Quests, questId, quantities);

        QuestProgressUpdate? result = _questService.TurnIn(
            session.Quests,
            questId,
            _clock,
            session.Inventory,
            _itemDefinitions,
            out string? error);

        if (result is null)
        {
            await Clients.Caller.SendAsync("QuestRejected", new QuestRejectedEvent(error ?? "Cannot turn in quest."));
            return;
        }

        // Apply experience reward, if any.
        int xpGained = 0;
        foreach (QuestRewardDefinition reward in result.AppliedRewards)
        {
            if (reward.Type == QuestRewardType.Experience)
            {
                xpGained += reward.Quantity;
            }
        }
        if (xpGained > 0)
        {
            session.Experience += xpGained;
        }

        // Unlock doors / apply side effects.
        foreach (QuestUnlockDefinition unlock in result.AppliedUnlocks)
        {
            if (unlock.Type == QuestUnlockType.Door)
            {
                bool newlyUnlocked = _doorManager.Unlock(unlock.DoorId);
                if (newlyUnlocked)
                {
                    Position doorPos = _doorManager.GetPosition(unlock.DoorId);
                    await Clients.Caller.SendAsync("DoorUnlocked",
                        new DoorUnlockedEvent(unlock.DoorId, doorPos.X, doorPos.Y));
                    SendToNearbyIncludingSelf(session, "DoorUnlocked",
                        new DoorUnlockedEvent(unlock.DoorId, doorPos.X, doorPos.Y));
                }
            }
        }

        _sessionStore.MarkDirty(Context.ConnectionId);

        string summary = FormatRewardSummary(result.AppliedRewards);
        await Clients.Caller.SendAsync("QuestCompleted", new QuestCompletedEvent(questId, def.Name, summary));
        await SendQuestLogSnapshotAsync(session, nearNpcId: def.TurnInNpcId);

        if (xpGained > 0)
        {
            int totalForLevel = ExperienceTable.RequiredExperienceFor(session.Level);
            await Clients.Caller.SendAsync("ExperienceGained",
                new ExperienceGainedEvent(xpGained, session.Experience, session.Level, totalForLevel));
        }

        InventorySnapshot inventorySnapshot = BuildInventorySnapshot(session);
        await Clients.Caller.SendAsync("InventoryUpdated", new InventoryUpdatedEvent(inventorySnapshot));
    }

    private static string FormatRewardSummary(IReadOnlyList<QuestRewardDefinition> rewards)
    {
        if (rewards.Count == 0)
        {
            return "Quest complete.";
        }

        var parts = new List<string>();
        foreach (QuestRewardDefinition reward in rewards)
        {
            if (reward.Type == QuestRewardType.Experience)
            {
                parts.Add($"{reward.Quantity} XP");
            }
            else if (reward.Type == QuestRewardType.Item)
            {
                parts.Add($"{reward.Quantity}x {reward.ItemId}");
            }
        }
        return string.Join(", ", parts);
    }

    private QuestInfo[] BuildActiveQuestInfos(GuestSession session)
    {
        var list = new List<QuestInfo>();
        foreach (QuestDefinition def in _questService.Definitions)
        {
            QuestProgress? progress = session.Quests.Get(def.Id);
            if (progress is null)
            {
                continue;
            }

            QuestInfo? info = BuildQuestInfo(def, progress);
            if (info is not null)
            {
                list.Add(info);
            }
        }
        return list.ToArray();
    }

    private QuestInfo[] BuildAvailableQuestInfos(GuestSession session, string? nearNpcId)
    {
        if (nearNpcId is null)
        {
            return Array.Empty<QuestInfo>();
        }

        var list = new List<QuestInfo>();
        foreach (QuestDefinition def in _questService.Definitions)
        {
            if (!string.Equals(def.GiverNpcId, nearNpcId, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            if (session.Quests.Get(def.Id) is not null)
            {
                continue;
            }

            string? lockedReason = _questService.GetPrerequisiteReason(def, session.Quests, _doorManager);

            list.Add(new QuestInfo(
                def.Id,
                def.Name,
                def.Description,
                QuestState.NotStarted.ToString(),
                def.Objectives
                    .Select(o => new QuestObjectiveInfo(o.Id, o.Description, 0, o.RequiredQuantity, false))
                    .ToArray(),
                Locked: lockedReason is not null,
                LockedReason: lockedReason));
        }
        return list.ToArray();
    }

    private QuestInfo? BuildQuestInfoForActive(GuestSession session, QuestDefinition def)
    {
        QuestProgress? progress = session.Quests.Get(def.Id);
        if (progress is null)
        {
            return null;
        }
        return BuildQuestInfo(def, progress);
    }

    private static QuestInfo? BuildQuestInfo(QuestDefinition def, QuestProgress progress)
    {
        var objectiveInfos = new List<QuestObjectiveInfo>();
        foreach (QuestObjectiveDefinition obj in def.Objectives)
        {
            QuestObjectiveProgress? op = progress.Objectives.FirstOrDefault(o => o.ObjectiveId == obj.Id);
            int current = op?.CurrentQuantity ?? 0;
            bool done = op?.Completed ?? false;
            objectiveInfos.Add(new QuestObjectiveInfo(obj.Id, obj.Description, current, obj.RequiredQuantity, done));
        }

        return new QuestInfo(
            def.Id,
            def.Name,
            def.Description,
            progress.State.ToString(),
            objectiveInfos.ToArray());
    }

    private async Task SendQuestLogSnapshotAsync(GuestSession session, string? nearNpcId)
    {
        string? resolvedNpcId = null;
        string? resolvedDefinitionId = null;
        if (!string.IsNullOrWhiteSpace(nearNpcId))
        {
            NpcInstance? npc = _npcManager.Get($"npc-{nearNpcId}");
            if (npc is not null && ChebyshevDistance(session.Position, npc.Position) <= NpcInteractionRadius)
            {
                resolvedNpcId = nearNpcId;
                resolvedDefinitionId = npc.Definition.Id;
            }
        }

        QuestLogSnapshot snapshot = new(
            BuildActiveQuestInfos(session),
            BuildAvailableQuestInfos(session, resolvedDefinitionId),
            resolvedNpcId);
        await Clients.Caller.SendAsync("QuestLogSnapshot", snapshot);
    }

    private async Task EmitQuestUpdatesAsync(GuestSession session, IReadOnlyList<QuestProgressUpdate> updates)
    {
        foreach (QuestProgressUpdate update in updates)
        {
            QuestDefinition? def = _questService.Get(update.Progress.QuestId);
            if (def is null)
            {
                continue;
            }

            QuestInfo? info = BuildQuestInfo(def, update.Progress);
            if (info is null)
            {
                continue;
            }
            await Clients.Caller.SendAsync("QuestProgress",
                new QuestProgressEvent(update.Progress.QuestId, info.Objectives, info.State));
        }
    }
}
