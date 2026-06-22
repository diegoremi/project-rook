using ProjectRook.Game.Currency;

namespace ProjectRook.Game.Npcs;

public sealed class ShopService
{
    public const int HealPriceCopperCoins = 500;

    private readonly IReadOnlyDictionary<string, ShopDefinition> _shops;
    private readonly IReadOnlyDictionary<string, ItemDefinition> _itemDefinitions;

    public ShopService(
        IReadOnlyDictionary<string, ShopDefinition> shops,
        IReadOnlyDictionary<string, ItemDefinition> itemDefinitions)
    {
        _shops = shops;
        _itemDefinitions = itemDefinitions;
    }

    public IReadOnlyList<ShopItemInfo> GetCatalog(string shopId)
    {
        if (!_shops.TryGetValue(shopId, out ShopDefinition? shop))
        {
            return Array.Empty<ShopItemInfo>();
        }

        var items = new List<ShopItemInfo>();
        foreach (string itemId in shop.Sells)
        {
            ShopItemInfo? info = BuildItemInfo(itemId);
            if (info is not null)
            {
                items.Add(info);
            }
        }
        return items;
    }

    public ShopItemInfo? GetItemInfo(string itemId)
    {
        return BuildItemInfo(itemId);
    }

    public ShopResult Buy(string shopId, string itemId, int quantity, Inventory inventory)
    {
        if (quantity <= 0)
        {
            return ShopResult.Fail(ShopError.InvalidQuantity, "Quantity must be positive.");
        }

        if (!_shops.TryGetValue(shopId, out ShopDefinition? shop))
        {
            return ShopResult.Fail(ShopError.UnknownShop, "This merchant has nothing to sell.");
        }

        if (!shop.Sells.Contains(itemId))
        {
            return ShopResult.Fail(ShopError.ItemNotInCatalog, "I do not sell that item.");
        }

        if (!_itemDefinitions.TryGetValue(itemId, out ItemDefinition? def))
        {
            return ShopResult.Fail(ShopError.UnknownItem, "That item does not exist.");
        }

        if (def.BuyValue <= 0)
        {
            return ShopResult.Fail(ShopError.ItemNotForSale, "I cannot sell that item.");
        }

        int totalCostCopper = def.BuyValue * quantity;
        if (WalletTotalCopper(inventory) < totalCostCopper)
        {
            return ShopResult.Fail(ShopError.InsufficientFunds,
                $"You need {Coin.Format(totalCostCopper)}.");
        }

        if (!inventory.CanAddItem(itemId, quantity))
        {
            return ShopResult.Fail(ShopError.BackpackFull, "Your backpack is too full to carry that.");
        }

        Dictionary<string, int>? withdrawn = TryTakePayment(inventory, totalCostCopper);
        if (withdrawn is null)
        {
            return ShopResult.Fail(ShopError.InsufficientFunds, "You do not have enough coin.");
        }

        InventoryResult addResult = inventory.PickUpItem(itemId, quantity);
        if (!addResult.Success)
        {
            RefundPayment(inventory, withdrawn);
            return ShopResult.Fail(ShopError.BackpackFull, "Your backpack is too full to carry that.");
        }

        return ShopResult.Ok(totalCostCopper);
    }

    public ShopResult Sell(string itemId, int quantity, Inventory inventory)
    {
        if (quantity <= 0)
        {
            return ShopResult.Fail(ShopError.InvalidQuantity, "Quantity must be positive.");
        }

        if (Coin.IsCoin(itemId))
        {
            return ShopResult.Fail(ShopError.ItemNotForSale, "I cannot buy coins from you.");
        }

        if (!_itemDefinitions.TryGetValue(itemId, out ItemDefinition? def))
        {
            return ShopResult.Fail(ShopError.UnknownItem, "That item does not exist.");
        }

        if (def.SellValue <= 0 || def.Category == ItemCategory.QuestItem)
        {
            return ShopResult.Fail(ShopError.ItemNotForSale, "I will not buy that item.");
        }

        if (inventory.CountItemQuantity(itemId) < quantity)
        {
            return ShopResult.Fail(ShopError.InsufficientQuantity, "You do not have that many to sell.");
        }

        int totalPayoutCopper = def.SellValue * quantity;

        if (!CanAddChange(inventory, totalPayoutCopper))
        {
            return ShopResult.Fail(ShopError.BackpackFull, "You have no room for the payment.");
        }

        InventoryResult removeResult = inventory.RemoveItemQuantity(itemId, quantity);
        if (!removeResult.Success)
        {
            return ShopResult.Fail(ShopError.InsufficientQuantity, "You do not have that many to sell.");
        }

        GiveChange(inventory, totalPayoutCopper);

        return ShopResult.OkWithPayout(totalPayoutCopper);
    }

    public ShopResult Heal(Inventory inventory, int health, int maxHealth, out int newHealth, out int cost)
    {
        newHealth = health;
        cost = HealPriceCopperCoins;

        if (health >= maxHealth)
        {
            return ShopResult.Fail(ShopError.None, "You are already at full health.");
        }

        if (WalletTotalCopper(inventory) < HealPriceCopperCoins)
        {
            return ShopResult.Fail(ShopError.InsufficientFunds,
                $"Healing costs {Coin.Format(HealPriceCopperCoins)}.");
        }

        Dictionary<string, int>? withdrawn = TryTakePayment(inventory, HealPriceCopperCoins);
        if (withdrawn is null)
        {
            return ShopResult.Fail(ShopError.InsufficientFunds,
                $"Healing costs {Coin.Format(HealPriceCopperCoins)}.");
        }

        newHealth = maxHealth;
        return ShopResult.Ok(HealPriceCopperCoins);
    }

    private ShopItemInfo? BuildItemInfo(string itemId)
    {
        if (!_itemDefinitions.TryGetValue(itemId, out ItemDefinition? def))
        {
            return null;
        }

        return new ShopItemInfo(
            def.Id,
            def.Name,
            def.BuyValue,
            def.SellValue,
            def.Category.ToString(),
            def.EquipmentSlot?.ToString(),
            def.Stackable,
            def.MaxStack);
    }

    private static int WalletTotalCopper(Inventory inventory)
    {
        int total = 0;
        foreach (string denom in Coin.Denominations)
        {
            total += Coin.ValueInCopper(denom) * inventory.CountItemQuantity(denom);
        }
        return total;
    }

    /// <summary>
    /// Takes a total copper amount from the wallet, withdrawing from the
    /// highest denomination first. Returns the breakdown for refund on
    /// failure, or null if the wallet doesn't have enough.
    /// </summary>
    private static Dictionary<string, int>? TryTakePayment(Inventory inventory, int totalCopper)
    {
        if (totalCopper < 0)
        {
            return null;
        }
        if (totalCopper == 0)
        {
            return new Dictionary<string, int>();
        }

        var taken = new Dictionary<string, int>();
        int remaining = totalCopper;

        foreach (string denom in Coin.Denominations)
        {
            if (remaining <= 0)
            {
                break;
            }

            int unitValue = Coin.ValueInCopper(denom);
            if (unitValue <= 0)
            {
                continue;
            }

            int available = inventory.CountItemQuantity(denom);
            if (available <= 0)
            {
                continue;
            }

            int needed = remaining / unitValue;
            int toTake = Math.Min(available, needed);
            if (toTake <= 0)
            {
                continue;
            }

            InventoryResult removeResult = inventory.RemoveItemQuantity(denom, toTake);
            if (!removeResult.Success)
            {
                RefundPayment(inventory, taken);
                return null;
            }

            taken[denom] = toTake;
            remaining -= toTake * unitValue;
        }

        if (remaining > 0)
        {
            RefundPayment(inventory, taken);
            return null;
        }

        return taken;
    }

    private static void RefundPayment(Inventory inventory, Dictionary<string, int> taken)
    {
        foreach (KeyValuePair<string, int> kvp in taken)
        {
            inventory.PickUpItem(kvp.Key, kvp.Value);
        }
    }

    private static bool CanAddChange(Inventory inventory, int totalCopper)
    {
        int remaining = totalCopper;
        foreach (string denom in Coin.Denominations)
        {
            int unit = Coin.ValueInCopper(denom);
            if (unit <= 0)
            {
                continue;
            }
            int need = remaining / unit;
            if (need <= 0)
            {
                continue;
            }
            int freeSlots = inventory.Backpack.Capacity - inventory.Backpack.UsedSlotCount;
            if (freeSlots >= need)
            {
                return true;
            }
        }
        return false;
    }

    private static void GiveChange(Inventory inventory, int totalCopper)
    {
        int remaining = totalCopper;
        foreach (string denom in Coin.Denominations)
        {
            int unit = Coin.ValueInCopper(denom);
            if (unit <= 0)
            {
                continue;
            }
            int qty = remaining / unit;
            if (qty > 0)
            {
                inventory.PickUpItem(denom, qty);
                remaining %= unit;
            }
            if (remaining == 0)
            {
                break;
            }
        }
    }
}
