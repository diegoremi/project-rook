namespace ProjectRook.Game.Npcs;

public sealed record ShopDefinition(
    string Id,
    IReadOnlyList<string> Sells);
