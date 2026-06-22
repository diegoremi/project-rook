namespace ProjectRook.Game;

public sealed class Container
{
    private readonly ItemStack?[] _slots;
    private readonly string? _containerItemId;

    public int Capacity { get; }
    public string? ContainerItemId => _containerItemId;

    public Container(int capacity, string? containerItemId = null)
    {
        if (capacity < 0)
        {
            throw new ArgumentException("Capacity cannot be negative.", nameof(capacity));
        }

        Capacity = capacity;
        _slots = new ItemStack?[capacity];
        _containerItemId = containerItemId;
    }

    public ItemStack? GetSlot(int index)
    {
        if (index < 0 || index >= _slots.Length)
        {
            return null;
        }
        return _slots[index];
    }

    public bool IsEmpty
    {
        get
        {
            foreach (ItemStack? stack in _slots)
            {
                if (stack is not null)
                {
                    return false;
                }
            }
            return true;
        }
    }

    public int UsedSlotCount
    {
        get
        {
            int count = 0;
            foreach (ItemStack? stack in _slots)
            {
                if (stack is not null)
                {
                    count++;
                }
            }
            return count;
        }
    }

    public IReadOnlyList<ItemStack?> GetAllSlots()
    {
        return _slots.ToArray();
    }

    public InventoryResult AddItem(string itemId, int quantity, IReadOnlyDictionary<string, ItemDefinition> definitions)
    {
        if (quantity <= 0)
        {
            return InventoryResult.Fail(InventoryError.InsufficientQuantity, "Quantity must be positive.");
        }

        if (!definitions.TryGetValue(itemId, out ItemDefinition? def))
        {
            return InventoryResult.Fail(InventoryError.ItemDoesNotExist, $"Unknown item: {itemId}");
        }

        if (def.ContainerCapacity > 0 && itemId == _containerItemId)
        {
            return InventoryResult.Fail(InventoryError.ContainerCycle, "Cannot place a container inside itself.");
        }

        if (def.Stackable)
        {
            int remaining = MergeIntoExisting(itemId, quantity, def.MaxStack);
            if (remaining > 0)
            {
                int? emptySlot = FindEmptySlot();
                if (emptySlot is null)
                {
                    if (remaining < quantity)
                    {
                        return InventoryResult.Ok();
                    }
                    return InventoryResult.Fail(InventoryError.ContainerFull, "Container is full.");
                }

                _slots[emptySlot.Value] = new ItemStack(itemId, remaining);
            }
        }
        else
        {
            for (int i = 0; i < quantity; i++)
            {
                int? emptySlot = FindEmptySlot();
                if (emptySlot is null)
                {
                    if (i > 0)
                    {
                        return InventoryResult.Ok();
                    }
                    return InventoryResult.Fail(InventoryError.ContainerFull, "Container is full.");
                }

                _slots[emptySlot.Value] = new ItemStack(itemId, 1);
            }
        }

        return InventoryResult.Ok();
    }

    public ItemStack? RemoveFromSlot(int slotIndex, int quantity)
    {
        if (slotIndex < 0 || slotIndex >= _slots.Length)
        {
            return null;
        }

        ItemStack? stack = _slots[slotIndex];
        if (stack is null)
        {
            return null;
        }

        if (quantity >= stack.Quantity)
        {
            _slots[slotIndex] = null;
            return stack;
        }

        stack.Quantity -= quantity;
        return new ItemStack(stack.ItemId, quantity);
    }

    public int CountQuantity(string itemId)
    {
        int count = 0;
        foreach (ItemStack? stack in _slots)
        {
            if (stack is not null && stack.ItemId == itemId)
            {
                count += stack.Quantity;
            }
        }
        return count;
    }

    public InventoryResult RemoveQuantity(string itemId, int quantity)
    {
        if (quantity <= 0)
        {
            return InventoryResult.Fail(InventoryError.InsufficientQuantity, "Quantity must be positive.");
        }

        int available = CountQuantity(itemId);
        if (available < quantity)
        {
            return InventoryResult.Fail(InventoryError.InsufficientQuantity,
                $"Not enough '{itemId}' to remove {quantity}.");
        }

        int remaining = quantity;
        for (int i = 0; i < _slots.Length && remaining > 0; i++)
        {
            ItemStack? stack = _slots[i];
            if (stack is not null && stack.ItemId == itemId)
            {
                int toRemove = Math.Min(stack.Quantity, remaining);
                stack.Quantity -= toRemove;
                remaining -= toRemove;
                if (stack.Quantity <= 0)
                {
                    _slots[i] = null;
                }
            }
        }

        return InventoryResult.Ok();
    }

    public bool CanAdd(string itemId, int quantity, IReadOnlyDictionary<string, ItemDefinition> definitions)
    {
        if (quantity <= 0)
        {
            return false;
        }

        if (!definitions.TryGetValue(itemId, out ItemDefinition? def))
        {
            return false;
        }

        if (def.ContainerCapacity > 0 && itemId == _containerItemId)
        {
            return false;
        }

        if (def.Stackable)
        {
            int remaining = quantity;
            foreach (ItemStack? stack in _slots)
            {
                if (stack is not null && stack.ItemId == itemId)
                {
                    int space = def.MaxStack - stack.Quantity;
                    if (space > 0)
                    {
                        remaining -= Math.Min(space, remaining);
                    }
                }
                if (remaining <= 0)
                {
                    return true;
                }
            }

            for (int i = 0; i < _slots.Length && remaining > 0; i++)
            {
                if (_slots[i] is null)
                {
                    int space = def.MaxStack;
                    remaining -= Math.Min(space, remaining);
                }
            }

            return remaining <= 0;
        }
        else
        {
            int emptySlots = 0;
            for (int i = 0; i < _slots.Length; i++)
            {
                if (_slots[i] is null)
                {
                    emptySlots++;
                }
            }
            return emptySlots >= quantity;
        }
    }

    public void ClearSlot(int slotIndex)
    {
        if (slotIndex >= 0 && slotIndex < _slots.Length)
        {
            _slots[slotIndex] = null;
        }
    }

    public void SetSlotForRestore(int slotIndex, ItemStack stack)
    {
        if (slotIndex < 0 || slotIndex >= _slots.Length)
        {
            throw new ArgumentOutOfRangeException(nameof(slotIndex));
        }

        if (_slots[slotIndex] is not null)
        {
            throw new InvalidOperationException($"Slot {slotIndex} is already occupied during restore.");
        }

        _slots[slotIndex] = stack;
    }

    public InventoryResult MoveItem(int fromSlot, int toSlot, IReadOnlyDictionary<string, ItemDefinition> definitions)
    {
        if (fromSlot == toSlot)
        {
            return InventoryResult.Fail(InventoryError.SameSlot, "Source and destination are the same slot.");
        }

        if (fromSlot < 0 || fromSlot >= _slots.Length)
        {
            return InventoryResult.Fail(InventoryError.InvalidSlot, "Invalid source slot.");
        }

        if (toSlot < 0 || toSlot >= _slots.Length)
        {
            return InventoryResult.Fail(InventoryError.InvalidSlot, "Invalid destination slot.");
        }

        ItemStack? source = _slots[fromSlot];
        if (source is null)
        {
            return InventoryResult.Fail(InventoryError.ItemNotFound, "Source slot is empty.");
        }

        ItemStack? dest = _slots[toSlot];

        if (dest is null)
        {
            _slots[toSlot] = source;
            _slots[fromSlot] = null;
            return InventoryResult.Ok();
        }

        if (dest.ItemId == source.ItemId && definitions.TryGetValue(source.ItemId, out ItemDefinition? def) && def.Stackable)
        {
            int space = def.MaxStack - dest.Quantity;
            if (space <= 0)
            {
                _slots[toSlot] = source;
                _slots[fromSlot] = dest;
                return InventoryResult.Ok();
            }

            int toMove = Math.Min(source.Quantity, space);
            dest.Quantity += toMove;
            source.Quantity -= toMove;

            if (source.Quantity <= 0)
            {
                _slots[fromSlot] = null;
            }

            return InventoryResult.Ok();
        }

        _slots[toSlot] = source;
        _slots[fromSlot] = dest;
        return InventoryResult.Ok();
    }

    public InventoryResult SplitStack(int fromSlot, int quantity, int toSlot, IReadOnlyDictionary<string, ItemDefinition> definitions)
    {
        if (fromSlot == toSlot)
        {
            return InventoryResult.Fail(InventoryError.SameSlot, "Source and destination are the same slot.");
        }

        if (fromSlot < 0 || fromSlot >= _slots.Length)
        {
            return InventoryResult.Fail(InventoryError.InvalidSlot, "Invalid source slot.");
        }

        if (toSlot < 0 || toSlot >= _slots.Length)
        {
            return InventoryResult.Fail(InventoryError.InvalidSlot, "Invalid destination slot.");
        }

        ItemStack? source = _slots[fromSlot];
        if (source is null)
        {
            return InventoryResult.Fail(InventoryError.ItemNotFound, "Source slot is empty.");
        }

        if (_slots[toSlot] is not null)
        {
            return InventoryResult.Fail(InventoryError.SlotOccupied, "Destination slot is not empty.");
        }

        if (quantity <= 0)
        {
            return InventoryResult.Fail(InventoryError.InsufficientQuantity, "Quantity must be positive.");
        }

        if (quantity >= source.Quantity)
        {
            return InventoryResult.Fail(InventoryError.InsufficientQuantity, "Cannot split entire stack. Use move instead.");
        }

        source.Quantity -= quantity;
        _slots[toSlot] = new ItemStack(source.ItemId, quantity);

        return InventoryResult.Ok();
    }

    public List<(string itemId, int quantity)> GetAllItems()
    {
        var items = new List<(string, int)>();
        foreach (ItemStack? stack in _slots)
        {
            if (stack is not null)
            {
                items.Add((stack.ItemId, stack.Quantity));
            }
        }
        return items;
    }

    private int MergeIntoExisting(string itemId, int quantity, int maxStack)
    {
        int remaining = quantity;
        foreach (ItemStack? stack in _slots)
        {
            if (stack is not null && stack.ItemId == itemId)
            {
                int space = maxStack - stack.Quantity;
                if (space > 0)
                {
                    int toMerge = Math.Min(remaining, space);
                    stack.Quantity += toMerge;
                    remaining -= toMerge;
                    if (remaining <= 0)
                    {
                        return 0;
                    }
                }
            }
        }
        return remaining;
    }

    private int? FindEmptySlot()
    {
        for (int i = 0; i < _slots.Length; i++)
        {
            if (_slots[i] is null)
            {
                return i;
            }
        }
        return null;
    }
}
