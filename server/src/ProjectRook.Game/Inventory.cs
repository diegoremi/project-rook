namespace ProjectRook.Game;

public sealed class Inventory
{
    private readonly IReadOnlyDictionary<string, ItemDefinition> _definitions;
    private readonly Dictionary<EquipmentSlot, ItemStack?> _equipment;
    private Container _backpack;

    public Container Backpack => _backpack;

    public IReadOnlyDictionary<EquipmentSlot, ItemStack?> Equipment => _equipment;

    public Inventory(IReadOnlyDictionary<string, ItemDefinition> definitions)
    {
        _definitions = definitions;
        _equipment = new Dictionary<EquipmentSlot, ItemStack?>
        {
            { EquipmentSlot.Head, null },
            { EquipmentSlot.Armor, null },
            { EquipmentSlot.Legs, null },
            { EquipmentSlot.Feet, null },
            { EquipmentSlot.MainHand, null },
            { EquipmentSlot.OffHand, null },
            { EquipmentSlot.Backpack, null },
        };
        _backpack = new Container(0);
    }

    public void EquipBackpack(ItemStack backpack)
    {
        if (!_definitions.TryGetValue(backpack.ItemId, out ItemDefinition? def))
        {
            return;
        }

        if (def.Category != ItemCategory.Container || def.ContainerCapacity <= 0)
        {
            return;
        }

        _equipment[EquipmentSlot.Backpack] = backpack;
        _backpack = new Container(def.ContainerCapacity, backpack.ItemId);
    }

    public int GetAttackBonus()
    {
        int bonus = 0;
        foreach (ItemStack? stack in _equipment.Values)
        {
            if (stack is not null && _definitions.TryGetValue(stack.ItemId, out ItemDefinition? def))
            {
                bonus += def.Attack;
            }
        }
        return bonus;
    }

    public int GetDefenseBonus()
    {
        int bonus = 0;
        foreach (ItemStack? stack in _equipment.Values)
        {
            if (stack is not null && _definitions.TryGetValue(stack.ItemId, out ItemDefinition? def))
            {
                bonus += def.Defense;
            }
        }
        return bonus;
    }

    public int GetArmorBonus()
    {
        int bonus = 0;
        foreach (ItemStack? stack in _equipment.Values)
        {
            if (stack is not null && _definitions.TryGetValue(stack.ItemId, out ItemDefinition? def))
            {
                bonus += def.Armor;
            }
        }
        return bonus;
    }

    public ItemStack? GetEquipment(EquipmentSlot slot)
    {
        return _equipment.GetValueOrDefault(slot);
    }

    public InventoryResult EquipItem(int backpackSlotIndex)
    {
        ItemStack? item = _backpack.GetSlot(backpackSlotIndex);
        if (item is null)
        {
            return InventoryResult.Fail(InventoryError.ItemNotFound, "Backpack slot is empty.");
        }

        if (!_definitions.TryGetValue(item.ItemId, out ItemDefinition? def))
        {
            return InventoryResult.Fail(InventoryError.ItemDoesNotExist, $"Unknown item: {item.ItemId}");
        }

        if (def.EquipmentSlot is null)
        {
            return InventoryResult.Fail(InventoryError.InvalidItemForSlot, "This item cannot be equipped.");
        }

        EquipmentSlot slot = def.EquipmentSlot.Value;

        if (slot == EquipmentSlot.Backpack)
        {
            return EquipBackpackItem(backpackSlotIndex, item, def);
        }

        ItemStack? current = _equipment[slot];

        _backpack.ClearSlot(backpackSlotIndex);

        if (current is not null)
        {
            InventoryResult addResult = _backpack.AddItem(current.ItemId, current.Quantity, _definitions);
            if (!addResult.Success)
            {
                _backpack.AddItem(item.ItemId, item.Quantity, _definitions);
                return InventoryResult.Fail(InventoryError.ContainerFull, "Cannot swap: backpack is full.");
            }
        }

        _equipment[slot] = item;
        return InventoryResult.Ok();
    }

    private InventoryResult EquipBackpackItem(int backpackSlotIndex, ItemStack item, ItemDefinition def)
    {
        ItemStack? currentBackpack = _equipment[EquipmentSlot.Backpack];

        if (currentBackpack is not null && !_backpack.IsEmpty)
        {
            return InventoryResult.Fail(InventoryError.SlotOccupied,
                "Cannot replace backpack while it contains items.");
        }

        _backpack.ClearSlot(backpackSlotIndex);
        _equipment[EquipmentSlot.Backpack] = item;
        _backpack = new Container(def.ContainerCapacity, item.ItemId);

        return InventoryResult.Ok();
    }

    public InventoryResult UnequipItem(EquipmentSlot slot)
    {
        ItemStack? item = _equipment.GetValueOrDefault(slot);
        if (item is null)
        {
            return InventoryResult.Fail(InventoryError.ItemNotFound, "Equipment slot is empty.");
        }

        if (slot == EquipmentSlot.Backpack)
        {
            return InventoryResult.Fail(InventoryError.InvalidItemForSlot,
                "Cannot unequip backpack.");
        }

        InventoryResult addResult = _backpack.AddItem(item.ItemId, item.Quantity, _definitions);
        if (!addResult.Success)
        {
            return InventoryResult.Fail(InventoryError.ContainerFull, "Backpack is full.");
        }

        _equipment[slot] = null;
        return InventoryResult.Ok();
    }

    public InventoryResult PickUpItem(string itemId, int quantity)
    {
        if (_backpack.Capacity == 0)
        {
            return InventoryResult.Fail(InventoryError.NoBackpackEquipped, "No backpack equipped.");
        }

        return _backpack.AddItem(itemId, quantity, _definitions);
    }

    public int CountItemQuantity(string itemId)
    {
        return _backpack.CountQuantity(itemId);
    }

    public InventoryResult RemoveItemQuantity(string itemId, int quantity)
    {
        if (_backpack.Capacity == 0)
        {
            return InventoryResult.Fail(InventoryError.NoBackpackEquipped, "No backpack equipped.");
        }

        return _backpack.RemoveQuantity(itemId, quantity);
    }

    public bool CanAddItem(string itemId, int quantity)
    {
        if (_backpack.Capacity == 0)
        {
            return false;
        }

        return _backpack.CanAdd(itemId, quantity, _definitions);
    }

    public void EquipFromSnapshot(EquipmentSlot slot, ItemStack stack)
    {
        if (slot == EquipmentSlot.Backpack)
        {
            throw new ArgumentException("Use EquipBackpack for the backpack slot.", nameof(slot));
        }

        _equipment[slot] = stack;
    }

    public void RestoreBackpack(string? containerItemId, int capacity, IReadOnlyList<ItemStackSnapshot?> slots)
    {
        _backpack = new Container(capacity, containerItemId);

        for (int i = 0; i < slots.Count; i++)
        {
            ItemStackSnapshot? snapshot = slots[i];
            if (snapshot is null || i >= _backpack.Capacity)
            {
                continue;
            }

            ItemStack? existing = _backpack.GetSlot(i);
            if (existing is not null)
            {
                continue;
            }

            if (!_definitions.TryGetValue(snapshot.ItemId, out ItemDefinition? def))
            {
                continue;
            }

            if (def.Stackable)
            {
                int remaining = MergeIntoBackpackForRestore(snapshot.ItemId, snapshot.Quantity, def.MaxStack, i);
                if (remaining > 0)
                {
                    _backpack.SetSlotForRestore(i, new ItemStack(snapshot.ItemId, remaining));
                }
            }
            else
            {
                if (snapshot.Quantity > _backpack.Capacity - i)
                {
                    _backpack.SetSlotForRestore(i, new ItemStack(snapshot.ItemId, 1));
                }
                else
                {
                    for (int q = 0; q < snapshot.Quantity && i + q < _backpack.Capacity; q++)
                    {
                        _backpack.SetSlotForRestore(i + q, new ItemStack(snapshot.ItemId, 1));
                    }
                }
            }
        }
    }

    private int MergeIntoBackpackForRestore(string itemId, int quantity, int maxStack, int fromIndex)
    {
        int remaining = quantity;
        for (int i = 0; i < fromIndex; i++)
        {
            ItemStack? stack = _backpack.GetSlot(i);
            if (stack is not null && stack.ItemId == itemId && stack.Quantity < maxStack)
            {
                int space = maxStack - stack.Quantity;
                int toMerge = Math.Min(remaining, space);
                stack.Quantity += toMerge;
                remaining -= toMerge;
                if (remaining <= 0)
                {
                    return 0;
                }
            }
        }
        return remaining;
    }

    public InventoryResult MoveItemInBackpack(int fromSlot, int toSlot)
    {
        return _backpack.MoveItem(fromSlot, toSlot, _definitions);
    }

    public InventoryResult SplitStackInBackpack(int fromSlot, int quantity, int toSlot)
    {
        return _backpack.SplitStack(fromSlot, quantity, toSlot, _definitions);
    }

    /// <summary>
    /// Consolidates coin stacks in the backpack by promoting 100 copper to
    /// 1 silver, 100 silver to 1 gold, and 100 gold to 1 platinum.
    /// Returns the number of coins promoted up the chain.
    /// </summary>
    public int ConsolidateCoins()
    {
        int promotions = 0;
        promotions += PromoteCoins(Currency.Coin.Copper, Currency.Coin.Silver, Currency.Coin.CopperPerSilver);
        promotions += PromoteCoins(Currency.Coin.Silver, Currency.Coin.Gold, Currency.Coin.SilverPerGold);
        promotions += PromoteCoins(Currency.Coin.Gold, Currency.Coin.Platinum, Currency.Coin.GoldPerPlatinum);
        return promotions;
    }

    private int PromoteCoins(string fromItem, string toItem, int ratio)
    {
        if (!_definitions.TryGetValue(toItem, out ItemDefinition? _))
        {
            return 0;
        }

        int available = _backpack.CountQuantity(fromItem);
        if (available < ratio)
        {
            return 0;
        }

        int promotions = available / ratio;
        InventoryResult remove = _backpack.RemoveQuantity(fromItem, promotions * ratio);
        if (!remove.Success)
        {
            return 0;
        }

        InventoryResult add = _backpack.AddItem(toItem, promotions, _definitions);
        return add.Success ? promotions : 0;
    }

    public bool IsContainerCycle(string itemId, int targetSlotIndex)
    {
        if (!_definitions.TryGetValue(itemId, out ItemDefinition? def))
        {
            return false;
        }

        if (def.ContainerCapacity <= 0)
        {
            return false;
        }

        return itemId == _backpack.ContainerItemId;
    }
}
