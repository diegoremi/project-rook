using System.Text.Json;

namespace ProjectRook.Game.Npcs;

public sealed class ShopDefinitionLoader
{
    private readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    public ShopDefinition Load(string filePath)
    {
        if (!File.Exists(filePath))
        {
            throw new FileNotFoundException($"Shop definition file not found: {filePath}", filePath);
        }

        string json = File.ReadAllText(filePath);
        ShopDefinitionJson? def = JsonSerializer.Deserialize<ShopDefinitionJson>(json, _jsonOptions);

        if (def is null)
        {
            throw new InvalidOperationException($"Failed to deserialize shop definition: {filePath}");
        }

        Validate(def, filePath);

        return new ShopDefinition(def.Id, def.Sells?.ToList() ?? new List<string>());
    }

    public Dictionary<string, ShopDefinition> LoadAll(string directoryPath)
    {
        if (!Directory.Exists(directoryPath))
        {
            throw new DirectoryNotFoundException($"Shop definitions directory not found: {directoryPath}");
        }

        var definitions = new Dictionary<string, ShopDefinition>();
        foreach (string file in Directory.GetFiles(directoryPath, "*.json"))
        {
            ShopDefinition def = Load(file);
            definitions[def.Id] = def;
        }

        return definitions;
    }

    private static void Validate(ShopDefinitionJson def, string filePath)
    {
        if (string.IsNullOrWhiteSpace(def.Id))
        {
            throw new InvalidDataException($"Shop definition in {filePath} has empty 'id'.");
        }
    }
}

internal sealed class ShopDefinitionJson
{
    public string Id { get; set; } = string.Empty;
    public List<string>? Sells { get; set; }
}
