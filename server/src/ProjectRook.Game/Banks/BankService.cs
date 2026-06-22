namespace ProjectRook.Game.Banks;

/// <summary>
/// Per-character bank vault. Backed by a <see cref="Container"/> and
/// persisted through <c>IBankRepository</c>. Banks auto-consolidate
/// coin stacks on every deposit so the player never has to manually
/// roll up 100 copper into a single silver coin.
/// </summary>
public sealed class BankService
{
    public const int DefaultCapacity = 200;

    private readonly object _lock = new();
    private readonly Dictionary<Guid, Container> _banks = new();
    private readonly IReadOnlyDictionary<string, ItemDefinition> _itemDefinitions;

    public BankService(IReadOnlyDictionary<string, ItemDefinition> itemDefinitions)
    {
        _itemDefinitions = itemDefinitions;
    }

    public Container GetOrCreate(Guid characterId, int capacity = DefaultCapacity)
    {
        lock (_lock)
        {
            if (!_banks.TryGetValue(characterId, out Container? bank))
            {
                bank = new Container(capacity);
                _banks[characterId] = bank;
            }
            return bank;
        }
    }

    public Container? Get(Guid characterId)
    {
        lock (_lock)
        {
            return _banks.GetValueOrDefault(characterId);
        }
    }

    public void Restore(Guid characterId, Container bank)
    {
        lock (_lock)
        {
            _banks[characterId] = bank;
        }
    }

    public bool Remove(Guid characterId)
    {
        lock (_lock)
        {
            return _banks.Remove(characterId);
        }
    }

    public IReadOnlyDictionary<Guid, Container> Snapshot()
    {
        lock (_lock)
        {
            return new Dictionary<Guid, Container>(_banks);
        }
    }

    /// <summary>
    /// Adds an item to the bank and consolidates coin stacks upward
    /// (100 copper → 1 silver, 100 silver → 1 gold, etc.). The auto-
    /// consolidation runs in a loop until no denomination is at its
    /// conversion threshold, so depositing 250 copper ends up as
    /// 2 silver + 50 copper.
    /// </summary>
    public InventoryResult Deposit(Guid characterId, string itemId, int quantity)
    {
        if (quantity <= 0)
        {
            return InventoryResult.Fail(InventoryError.InsufficientQuantity, "Quantity must be positive.");
        }

        Container bank = GetOrCreate(characterId);
        lock (_lock)
        {
            InventoryResult addResult = bank.AddItem(itemId, quantity, _itemDefinitions);
            if (!addResult.Success)
            {
                return addResult;
            }

            ConsolidateLocked(bank);
            return InventoryResult.Ok();
        }
    }

    public InventoryResult Withdraw(Guid characterId, string itemId, int quantity)
    {
        if (quantity <= 0)
        {
            return InventoryResult.Fail(InventoryError.InsufficientQuantity, "Quantity must be positive.");
        }

        Container? bank = Get(characterId);
        if (bank is null)
        {
            return InventoryResult.Fail(InventoryError.ItemNotFound, "Bank account is empty.");
        }

        lock (_lock)
        {
            return bank.RemoveQuantity(itemId, quantity);
        }
    }

    public InventoryResult WithdrawFromSlot(Guid characterId, int slotIndex, int quantity)
    {
        if (quantity <= 0)
        {
            return InventoryResult.Fail(InventoryError.InsufficientQuantity, "Quantity must be positive.");
        }

        Container? bank = Get(characterId);
        if (bank is null)
        {
            return InventoryResult.Fail(InventoryError.ItemNotFound, "Bank account is empty.");
        }

        lock (_lock)
        {
            ItemStack? removed = bank.RemoveFromSlot(slotIndex, quantity);
            if (removed is null)
            {
                return InventoryResult.Fail(InventoryError.ItemNotFound, "Slot is empty.");
            }
            return InventoryResult.Ok();
        }
    }

    private void ConsolidateLocked(Container bank)
    {
        bool merged = true;
        int safety = 8;
        while (merged && safety-- > 0)
        {
            merged = false;
            merged |= TryPromoteLocked(bank, "copper-coin", "silver-coin", 100);
            merged |= TryPromoteLocked(bank, "silver-coin", "gold-coin", 100);
            merged |= TryPromoteLocked(bank, "gold-coin", "platinum-coin", 100);
        }
    }

    private bool TryPromoteLocked(Container bank, string fromItem, string toItem, int ratio)
    {
        if (!_itemDefinitions.TryGetValue(toItem, out ItemDefinition? toDef))
        {
            return false;
        }

        int available = bank.CountQuantity(fromItem);
        if (available < ratio)
        {
            return false;
        }

        int promotions = available / ratio;
        InventoryResult remove = bank.RemoveQuantity(fromItem, promotions * ratio);
        if (!remove.Success)
        {
            return false;
        }

        InventoryResult add = bank.AddItem(toItem, promotions, _itemDefinitions);
        return add.Success;
    }
}
