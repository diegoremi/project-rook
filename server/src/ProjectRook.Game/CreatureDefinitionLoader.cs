using System.Text.Json;
using ProjectRook.Domain;

namespace ProjectRook.Game;

public sealed class CreatureDefinitionLoader
{
    private readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    public CreatureDefinition Load(string filePath)
    {
        if (!File.Exists(filePath))
        {
            throw new FileNotFoundException($"Creature definition file not found: {filePath}", filePath);
        }

        string json = File.ReadAllText(filePath);
        CreatureDefinitionJson? def = JsonSerializer.Deserialize<CreatureDefinitionJson>(json, _jsonOptions);

        if (def is null)
        {
            throw new InvalidOperationException($"Failed to deserialize creature definition: {filePath}");
        }

        Validate(def, filePath);

        return new CreatureDefinition(
            def.Id,
            def.Name,
            def.Level,
            def.MaxHealth,
            def.Attack,
            def.Defense,
            def.AttackRange,
            def.AttackCooldownMs,
            def.MoveCooldownMs,
            def.DetectRange,
            def.ChaseRange,
            def.ExperienceReward,
            def.RespawnMs,
            def.LootTableId);
    }

    public Dictionary<string, CreatureDefinition> LoadAll(string directoryPath)
    {
        if (!Directory.Exists(directoryPath))
        {
            throw new DirectoryNotFoundException($"Creature definitions directory not found: {directoryPath}");
        }

        var definitions = new Dictionary<string, CreatureDefinition>();
        foreach (string file in Directory.GetFiles(directoryPath, "*.json"))
        {
            CreatureDefinition def = Load(file);
            definitions[def.Id] = def;
        }

        return definitions;
    }

    private static void Validate(CreatureDefinitionJson def, string filePath)
    {
        if (string.IsNullOrWhiteSpace(def.Id))
        {
            throw new InvalidDataException($"Creature definition in {filePath} has empty 'id'.");
        }

        if (string.IsNullOrWhiteSpace(def.Name))
        {
            throw new InvalidDataException($"Creature definition '{def.Id}' in {filePath} has empty 'name'.");
        }

        if (def.MaxHealth <= 0)
        {
            throw new InvalidDataException($"Creature definition '{def.Id}' in {filePath} has non-positive 'maxHealth'.");
        }

        if (def.Attack < 0)
        {
            throw new InvalidDataException($"Creature definition '{def.Id}' in {filePath} has negative 'attack'.");
        }

        if (def.Defense < 0)
        {
            throw new InvalidDataException($"Creature definition '{def.Id}' in {filePath} has negative 'defense'.");
        }

        if (def.AttackRange < 0)
        {
            throw new InvalidDataException($"Creature definition '{def.Id}' in {filePath} has negative 'attackRange'.");
        }

        if (def.DetectRange < 0)
        {
            throw new InvalidDataException($"Creature definition '{def.Id}' in {filePath} has negative 'detectRange'.");
        }

        if (def.ChaseRange < 0)
        {
            throw new InvalidDataException($"Creature definition '{def.Id}' in {filePath} has negative 'chaseRange'.");
        }

        if (def.ExperienceReward < 0)
        {
            throw new InvalidDataException($"Creature definition '{def.Id}' in {filePath} has negative 'experienceReward'.");
        }

        if (def.RespawnMs <= 0)
        {
            throw new InvalidDataException($"Creature definition '{def.Id}' in {filePath} has non-positive 'respawnMs'.");
        }

        if (def.AttackCooldownMs <= 0)
        {
            throw new InvalidDataException($"Creature definition '{def.Id}' in {filePath} has non-positive 'attackCooldownMs'.");
        }

        if (def.MoveCooldownMs <= 0)
        {
            throw new InvalidDataException($"Creature definition '{def.Id}' in {filePath} has non-positive 'moveCooldownMs'.");
        }
    }
}

internal sealed class CreatureDefinitionJson
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int Level { get; set; }
    public int MaxHealth { get; set; }
    public int Attack { get; set; }
    public int Defense { get; set; }
    public int AttackRange { get; set; }
    public int AttackCooldownMs { get; set; }
    public int MoveCooldownMs { get; set; }
    public int DetectRange { get; set; }
    public int ChaseRange { get; set; }
    public int ExperienceReward { get; set; }
    public int RespawnMs { get; set; }
    public string? LootTableId { get; set; }
}
