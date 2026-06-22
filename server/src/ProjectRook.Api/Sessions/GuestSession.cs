using System.Text.Json;
using ProjectRook.Domain;
using ProjectRook.Domain.Characters;
using ProjectRook.Game;
using ProjectRook.Game.Progression;
using ProjectRook.Game.Quests;
using ProjectRook.Game.Skills;

namespace ProjectRook.Api.Sessions;

public sealed class GuestSession
{
    public const int BaseMaxHealth = ExperienceTable.BaseMaxHealth;
    public const int BaseAttack = ExperienceTable.BaseAttack;
    public const int BaseDefense = ExperienceTable.BaseDefense;

    public Guid CharacterId { get; }
    public Guid AccountId { get; }
    public string PlayerId { get; }
    public string DisplayName { get; }
    public string ColorHex { get; }
    public string MapId { get; set; }
    public Position Position { get; set; }
    public Direction Direction { get; set; }
    public DateTimeOffset LastMoveAt { get; set; }
    public DateTimeOffset LastChatAt { get; set; }
    public DateTimeOffset LastAttackAt { get; set; }
    public int Health { get; set; }
    public int MaxHealth { get; private set; }
    public int Experience { get; set; }
    public int Level { get; set; }
    public int MaxCarryWeight { get; private set; }
    public Inventory Inventory { get; }
    public QuestLog Quests { get; }
    public CharacterSkills Skills { get; }
    public HashSet<string> VisibleCreatureIds { get; set; } = new();
    public HashSet<string> VisibleCorpseIds { get; set; } = new();
    public string? ActiveNpcId { get; set; }
    public string? ActiveShopId { get; set; }
    public HashSet<string> VisibleNpcIds { get; set; } = new();
    public HashSet<string> VisibleGroundItemIds { get; set; } = new();

    public int Attack => BaseAttack + (Level - ExperienceTable.MinLevel) * ExperienceTable.AttackPerLevel
        + Inventory.GetAttackBonus();
    public int Defense => BaseDefense + (Level - ExperienceTable.MinLevel) * ExperienceTable.DefensePerLevel
        + Inventory.GetDefenseBonus();
    public bool IsAlive => Health > 0;

    public GuestSession(
        Guid characterId,
        Guid accountId,
        string playerId,
        string displayName,
        string colorHex,
        string mapId,
        Position position,
        int health,
        int maxHealth,
        int experience,
        int level,
        int maxCarryWeight,
        Inventory inventory,
        QuestLog quests,
        CharacterSkills skills)
    {
        CharacterId = characterId;
        AccountId = accountId;
        PlayerId = playerId;
        DisplayName = displayName;
        ColorHex = colorHex;
        MapId = mapId;
        Position = position;
        Direction = Direction.South;
        Health = health;
        MaxHealth = maxHealth;
        Experience = experience;
        Level = level;
        MaxCarryWeight = maxCarryWeight;
        Inventory = inventory;
        Quests = quests;
        Skills = skills;
    }

    public static GuestSession FromCharacter(
        Character character,
        string colorHex,
        IReadOnlyDictionary<string, ItemDefinition> itemDefinitions,
        IReadOnlyDictionary<string, QuestDefinition> questDefinitions)
    {
        var inventory = new Inventory(itemDefinitions);

        try
        {
            CharacterInventorySnapshot snapshot = CharacterInventorySerializer.Deserialize(
                character.EquipmentJson,
                character.BackpackJson);
            CharacterInventorySerializer.Restore(inventory, snapshot);
        }
        catch (JsonException)
        {
            // Corrupted snapshot — start with empty inventory.
        }

        QuestLog quests = QuestLogSerializer.Deserialize(character.QuestsJson, questDefinitions);
        CharacterSkills skills = CharacterSkillsSerializer.Deserialize(character.SkillsJson);

        int maxHealth = character.MaxHealth > 0 ? character.MaxHealth : ExperienceTable.MaxHealthFor(character.Level);
        int maxCarryWeight = ExperienceTable.MaxCarryWeightFor(character.Level);

        return new GuestSession(
            character.Id,
            character.AccountId,
            $"player-{character.Id:N}",
            character.Name,
            colorHex,
            character.MapId,
            new Position(character.X, character.Y),
            character.Health,
            maxHealth,
            character.Experience,
            character.Level,
            maxCarryWeight,
            inventory,
            quests,
            skills);
    }

    public void WriteTo(Character character)
    {
        character.MapId = MapId;
        character.X = Position.X;
        character.Y = Position.Y;
        character.Health = Health;
        character.MaxHealth = MaxHealth;
        character.Experience = Experience;
        character.Level = Level;

        CharacterInventorySnapshot snapshot = CharacterInventorySerializer.Capture(Inventory);
        (string equipmentJson, string backpackJson) = CharacterInventorySerializer.Serialize(snapshot);
        character.EquipmentJson = equipmentJson;
        character.BackpackJson = backpackJson;
        character.QuestsJson = QuestLogSerializer.Serialize(Quests);
        character.SkillsJson = CharacterSkillsSerializer.Serialize(Skills);
    }

    public void ResetToSpawn(Position spawnPosition)
    {
        Position = spawnPosition;
        Direction = Direction.South;
        Health = MaxHealth;
        LastAttackAt = DateTimeOffset.MinValue;
        ActiveNpcId = null;
        ActiveShopId = null;
    }

    public LevelUpResult ApplyLevelUp(int newLevel)
    {
        LevelUpResult result = LevelUpService.Apply(newLevel, Level, Health, MaxHealth);
        if (!result.Changed)
        {
            return result;
        }

        Level = result.NewLevel;
        MaxHealth = result.MaxHealth;
        Health = result.Health;
        MaxCarryWeight = result.MaxCarryWeight;
        return result;
    }

    public DeathPenaltyResult ApplyDeathPenalty(int creatureLevel)
    {
        DeathPenaltyResult result = DeathPenalty.Apply(Level, Experience, creatureLevel);
        if (result.PenaltyApplied)
        {
            Experience = result.XpRemaining;
            Level = result.NewLevel;
        }
        return result;
    }
}
