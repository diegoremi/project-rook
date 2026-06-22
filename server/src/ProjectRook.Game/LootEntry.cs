namespace ProjectRook.Game;

public enum LootEntryType
{
    Item,
    Coin,
}

public sealed record LootEntry(
    string ItemId,
    double Probability,
    int MinQuantity,
    int MaxQuantity,
    LootEntryType Type = LootEntryType.Item);
