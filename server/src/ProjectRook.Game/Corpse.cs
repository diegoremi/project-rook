using ProjectRook.Domain;

namespace ProjectRook.Game;

public sealed class Corpse
{
    public string Id { get; }
    public Position Position { get; }
    public Container Items { get; }
    public string? OwnerPlayerId { get; }
    public DateTimeOffset CreatedAt { get; }
    public string CreatureName { get; }

    public bool IsEmpty => Items.IsEmpty;

    public Corpse(string id, Position position, Container items, string? ownerPlayerId, DateTimeOffset createdAt, string creatureName)
    {
        Id = id;
        Position = position;
        Items = items;
        OwnerPlayerId = ownerPlayerId;
        CreatedAt = createdAt;
        CreatureName = creatureName;
    }
}
