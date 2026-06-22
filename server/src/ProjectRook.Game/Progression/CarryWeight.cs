namespace ProjectRook.Game.Progression;

public static class CarryWeight
{
    public const int BackpackWeight = 0;

    public static int CalculateInventoryWeight(Inventory inventory, IReadOnlyDictionary<string, ItemDefinition> definitions)
    {
        ArgumentNullException.ThrowIfNull(inventory);
        ArgumentNullException.ThrowIfNull(definitions);

        int total = 0;

        foreach (ItemStack? stack in inventory.Equipment.Values)
        {
            if (stack is null)
            {
                continue;
            }
            if (definitions.TryGetValue(stack.ItemId, out ItemDefinition? def))
            {
                total += def.Weight * stack.Quantity;
            }
        }

        var slots = inventory.Backpack.GetAllSlots();
        for (int i = 0; i < slots.Count; i++)
        {
            ItemStack? stack = slots[i];
            if (stack is null)
            {
                continue;
            }
            if (definitions.TryGetValue(stack.ItemId, out ItemDefinition? def))
            {
                total += def.Weight * stack.Quantity;
            }
        }

        return total;
    }

    public static int AdditionalWeightFor(IReadOnlyDictionary<string, ItemDefinition> definitions, string itemId, int quantity)
    {
        if (quantity <= 0 || !definitions.TryGetValue(itemId, out ItemDefinition? def))
        {
            return 0;
        }
        return def.Weight * quantity;
    }
}
