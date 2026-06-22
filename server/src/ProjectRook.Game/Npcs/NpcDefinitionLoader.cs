using System.Text.Json;

namespace ProjectRook.Game.Npcs;

public sealed class NpcDefinitionLoader
{
    private readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    public NpcDefinition Load(string filePath)
    {
        if (!File.Exists(filePath))
        {
            throw new FileNotFoundException($"NPC definition file not found: {filePath}", filePath);
        }

        string json = File.ReadAllText(filePath);
        NpcDefinitionJson? def = JsonSerializer.Deserialize<NpcDefinitionJson>(json, _jsonOptions);

        if (def is null)
        {
            throw new InvalidOperationException($"Failed to deserialize NPC definition: {filePath}");
        }

        Validate(def, filePath);

        var keywords = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (def.Keywords is not null)
        {
            foreach (KeyValuePair<string, string> pair in def.Keywords)
            {
                if (string.IsNullOrWhiteSpace(pair.Key))
                {
                    throw new InvalidDataException($"NPC definition '{def.Id}' in {filePath} has empty keyword.");
                }
                keywords[pair.Key.Trim().ToLowerInvariant()] = pair.Value;
            }
        }

        return new NpcDefinition(
            def.Id,
            def.Name,
            string.IsNullOrWhiteSpace(def.Color) ? "#cccccc" : def.Color,
            def.Greeting ?? string.Empty,
            keywords,
            string.IsNullOrWhiteSpace(def.ShopId) ? null : def.ShopId);
    }

    public Dictionary<string, NpcDefinition> LoadAll(string directoryPath)
    {
        if (!Directory.Exists(directoryPath))
        {
            throw new DirectoryNotFoundException($"NPC definitions directory not found: {directoryPath}");
        }

        var definitions = new Dictionary<string, NpcDefinition>();
        foreach (string file in Directory.GetFiles(directoryPath, "*.json"))
        {
            NpcDefinition def = Load(file);
            definitions[def.Id] = def;
        }

        return definitions;
    }

    private static void Validate(NpcDefinitionJson def, string filePath)
    {
        if (string.IsNullOrWhiteSpace(def.Id))
        {
            throw new InvalidDataException($"NPC definition in {filePath} has empty 'id'.");
        }

        if (string.IsNullOrWhiteSpace(def.Name))
        {
            throw new InvalidDataException($"NPC definition '{def.Id}' in {filePath} has empty 'name'.");
        }
    }
}

internal sealed class NpcDefinitionJson
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Color { get; set; }
    public string? Greeting { get; set; }
    public Dictionary<string, string>? Keywords { get; set; }
    public string? ShopId { get; set; }
}
