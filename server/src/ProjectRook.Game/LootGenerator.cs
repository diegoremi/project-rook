using ProjectRook.Game.Currency;

namespace ProjectRook.Game;

public sealed record LootItem(string ItemId, int Quantity);

public sealed class LootGenerator
{
    private readonly IReadOnlyDictionary<string, LootTable> _lootTables;
    private readonly IReadOnlyDictionary<string, ItemDefinition> _itemDefinitions;

    public LootGenerator(
        IReadOnlyDictionary<string, LootTable> lootTables,
        IReadOnlyDictionary<string, ItemDefinition> itemDefinitions)
    {
        _lootTables = lootTables;
        _itemDefinitions = itemDefinitions;
    }

    public IReadOnlyList<LootItem> Generate(string? lootTableId, IRandom random)
    {
        return Generate(lootTableId, creatureLevel: 1, random);
    }

    public IReadOnlyList<LootItem> Generate(string? lootTableId, int creatureLevel, IRandom random)
    {
        if (string.IsNullOrEmpty(lootTableId))
        {
            return Array.Empty<LootItem>();
        }

        if (!_lootTables.TryGetValue(lootTableId, out LootTable? table))
        {
            return Array.Empty<LootItem>();
        }

        var items = new List<LootItem>();

        foreach (LootEntry entry in table.Entries)
        {
            double roll = random.NextDouble();
            if (roll >= entry.Probability)
            {
                continue;
            }

            string itemId = entry.Type switch
            {
                LootEntryType.Coin => PickCoinForLevel(creatureLevel),
                _ => entry.ItemId,
            };

            if (!_itemDefinitions.ContainsKey(itemId))
            {
                continue;
            }

            int quantity = entry.MinQuantity;
            if (entry.MaxQuantity > entry.MinQuantity)
            {
                int range = entry.MaxQuantity - entry.MinQuantity;
                quantity = entry.MinQuantity + random.Next(0, range + 1);
            }

            if (quantity > 0)
            {
                items.Add(new LootItem(itemId, quantity));
            }
        }

        return items;
    }

    /// <summary>
    /// Maps a creature level to the most appropriate coin denomination.
    /// Levels 1-2 drop copper, 3-4 drop silver, 5-6 drop silver (slightly more),
    /// 7-8 drop gold. Mirrors Tibia-style progression.
    /// </summary>
    public static string PickCoinForLevel(int creatureLevel)
    {
        if (creatureLevel <= 2) return Coin.Copper;
        if (creatureLevel <= 4) return Coin.Silver;
        if (creatureLevel <= 6) return Coin.Silver;
        return Coin.Gold;
    }
}
