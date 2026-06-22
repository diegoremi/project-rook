using ProjectRook.Domain;

namespace ProjectRook.Game.World;

public sealed record GroundItem(
    string Id,
    string ItemId,
    int Quantity,
    Position Position,
    string OwnerPlayerId,
    DateTimeOffset CreatedAtUtc);
