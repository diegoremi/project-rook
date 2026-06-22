using ProjectRook.Domain.Characters;

namespace ProjectRook.Domain.Characters;

public sealed class Character
{
    public Guid Id { get; set; }
    public Guid AccountId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string MapId { get; set; } = "harbor-village";
    public int X { get; set; }
    public int Y { get; set; }
    public int Health { get; set; }
    public int MaxHealth { get; set; }
    public int Level { get; set; }
    public int Experience { get; set; }
    public string EquipmentJson { get; set; } = "{}";
    public string BackpackJson { get; set; } = "{}";
    public string QuestsJson { get; set; } = "{}";
    public string SkillsJson { get; set; } = "{}";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LastSavedAt { get; set; }

    public static Character CreateNew(
        Guid accountId,
        string name,
        Position spawnPosition,
        int maxHealth,
        string equipmentJson,
        string backpackJson,
        DateTimeOffset createdAt)
    {
        return new Character
        {
            Id = Guid.NewGuid(),
            AccountId = accountId,
            Name = name,
            MapId = "harbor-village",
            X = spawnPosition.X,
            Y = spawnPosition.Y,
            Health = maxHealth,
            MaxHealth = maxHealth,
            Level = 1,
            Experience = 0,
            EquipmentJson = equipmentJson,
            BackpackJson = backpackJson,
            QuestsJson = "{}",
            SkillsJson = "{}",
            CreatedAt = createdAt,
            LastSavedAt = createdAt,
        };
    }
}
