namespace ProjectRook.Game;

public sealed record LootTable(
    string Id,
    IReadOnlyList<LootEntry> Entries);
