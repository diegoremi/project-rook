using System.Text.Json;

namespace ProjectRook.Game;

public sealed class LootTableLoader
{
    private readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    public LootTable Load(string filePath)
    {
        if (!File.Exists(filePath))
        {
            throw new FileNotFoundException($"Loot table file not found: {filePath}", filePath);
        }

        string json = File.ReadAllText(filePath);
        LootTableJson? table = JsonSerializer.Deserialize<LootTableJson>(json, _jsonOptions);

        if (table is null)
        {
            throw new InvalidOperationException($"Failed to deserialize loot table: {filePath}");
        }

        Validate(table, filePath);

        var entries = table.Entries.Select(e => new LootEntry(
            e.ItemId,
            e.Probability,
            e.MinQuantity,
            e.MaxQuantity,
            ParseType(e.Type))).ToList();

        return new LootTable(table.Id, entries);
    }

    public Dictionary<string, LootTable> LoadAll(string directoryPath)
    {
        if (!Directory.Exists(directoryPath))
        {
            throw new DirectoryNotFoundException($"Loot tables directory not found: {directoryPath}");
        }

        var tables = new Dictionary<string, LootTable>();
        foreach (string file in Directory.GetFiles(directoryPath, "*.json"))
        {
            LootTable table = Load(file);
            tables[table.Id] = table;
        }

        return tables;
    }

    private static void Validate(LootTableJson table, string filePath)
    {
        if (string.IsNullOrWhiteSpace(table.Id))
        {
            throw new InvalidDataException($"Loot table in {filePath} has empty 'id'.");
        }

        if (table.Entries is null || table.Entries.Count == 0)
        {
            throw new InvalidDataException($"Loot table '{table.Id}' in {filePath} has no entries.");
        }

        for (int i = 0; i < table.Entries.Count; i++)
        {
            LootEntryJson entry = table.Entries[i];
            if (string.IsNullOrWhiteSpace(entry.ItemId))
            {
                throw new InvalidDataException(
                    $"Loot table '{table.Id}' in {filePath} entry {i} has empty 'itemId'.");
            }

            if (entry.Probability < 0 || entry.Probability > 1)
            {
                throw new InvalidDataException(
                    $"Loot table '{table.Id}' in {filePath} entry {i} has probability out of range [0,1].");
            }

            if (entry.MinQuantity < 0)
            {
                throw new InvalidDataException(
                    $"Loot table '{table.Id}' in {filePath} entry {i} has negative 'minQuantity'.");
            }

            if (entry.MaxQuantity < entry.MinQuantity)
            {
                throw new InvalidDataException(
                    $"Loot table '{table.Id}' in {filePath} entry {i} has maxQuantity less than minQuantity.");
            }
        }
    }

    private static LootEntryType ParseType(string? type)
    {
        if (string.IsNullOrWhiteSpace(type))
        {
            return LootEntryType.Item;
        }
        return type.ToLowerInvariant() switch
        {
            "coin" => LootEntryType.Coin,
            "item" => LootEntryType.Item,
            _ => LootEntryType.Item,
        };
    }
}

internal sealed class LootTableJson
{
    public string Id { get; set; } = string.Empty;
    public List<LootEntryJson> Entries { get; set; } = new();
}

internal sealed class LootEntryJson
{
    public string ItemId { get; set; } = string.Empty;
    public string? Type { get; set; }
    public double Probability { get; set; }
    public int MinQuantity { get; set; }
    public int MaxQuantity { get; set; }
}
