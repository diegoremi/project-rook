using ProjectRook.Domain;

namespace ProjectRook.Game;

public sealed class CorpseManager
{
    private readonly Dictionary<string, Corpse> _corpses = new();
    private readonly IClock _clock;
    private readonly Dictionary<string, ItemDefinition> _definitions;
    private readonly object _lock = new();

    public CorpseManager(IClock clock, Dictionary<string, ItemDefinition> definitions)
    {
        _clock = clock;
        _definitions = definitions;
    }

    public Corpse CreateCorpse(Position position, IReadOnlyList<LootItem> loot, string? ownerPlayerId, string creatureName)
    {
        lock (_lock)
        {
            string corpseId = $"corpse-{Guid.NewGuid():N}";
            var container = new Container(20);

            foreach (LootItem item in loot)
            {
                container.AddItem(item.ItemId, item.Quantity, _definitions);
            }

            var corpse = new Corpse(corpseId, position, container, ownerPlayerId, _clock.UtcNow, creatureName);
            _corpses[corpseId] = corpse;
            return corpse;
        }
    }

    public Corpse? GetCorpse(string corpseId)
    {
        lock (_lock)
        {
            return _corpses.GetValueOrDefault(corpseId);
        }
    }

    public IReadOnlyList<Corpse> GetCorpsesInRange(Position source, int radius)
    {
        lock (_lock)
        {
            return _corpses.Values
                .Where(c => !c.IsEmpty && InterestArea.IsInRange(source, c.Position, radius))
                .ToList();
        }
    }

    public CorpsePickupResult TryPickUpItem(string corpseId, int slotIndex, Inventory destination)
    {
        lock (_lock)
        {
            if (!_corpses.TryGetValue(corpseId, out Corpse? corpse))
            {
                return CorpsePickupResult.Fail("Corpse does not exist.");
            }

            ItemStack? item = corpse.Items.GetSlot(slotIndex);
            if (item is null)
            {
                return CorpsePickupResult.Fail("Slot is empty.");
            }

            InventoryResult addResult = destination.PickUpItem(item.ItemId, item.Quantity);
            if (!addResult.Success)
            {
                return CorpsePickupResult.Fail(addResult.Message ?? "Cannot pick up item.");
            }

            corpse.Items.ClearSlot(slotIndex);

            if (corpse.IsEmpty)
            {
                _corpses.Remove(corpseId);
                return CorpsePickupResult.Success(item.ItemId, item.Quantity, corpseId, true);
            }

            return CorpsePickupResult.Success(item.ItemId, item.Quantity, corpseId, false);
        }
    }

    public void RemoveEmptyCorpses()
    {
        lock (_lock)
        {
            List<string> toRemove = _corpses
                .Where(kvp => kvp.Value.IsEmpty)
                .Select(kvp => kvp.Key)
                .ToList();

            foreach (string id in toRemove)
            {
                _corpses.Remove(id);
            }
        }
    }

    public IReadOnlyList<Corpse> GetAllCorpses()
    {
        lock (_lock)
        {
            return _corpses.Values.ToList();
        }
    }
}

public readonly record struct CorpsePickupResult(
    bool IsSuccess,
    string? Reason,
    string? ItemId,
    int Quantity,
    string? CorpseId,
    bool CorpseEmptied)
{
    public static CorpsePickupResult Success(string itemId, int quantity, string corpseId, bool emptied)
    {
        return new CorpsePickupResult(true, null, itemId, quantity, corpseId, emptied);
    }

    public static CorpsePickupResult Fail(string reason)
    {
        return new CorpsePickupResult(false, reason, null, 0, null, false);
    }
}
