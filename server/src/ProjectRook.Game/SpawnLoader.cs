using System.Text.Json;
using ProjectRook.Domain;

namespace ProjectRook.Game;

public sealed record SpawnEntry(string CreatureId, int X, int Y);

public sealed class SpawnLoader
{
    private readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    public IReadOnlyList<SpawnEntry> Load(string filePath)
    {
        if (!File.Exists(filePath))
        {
            throw new FileNotFoundException($"Spawn file not found: {filePath}", filePath);
        }

        string json = File.ReadAllText(filePath);
        SpawnFileJson? spawnFile = JsonSerializer.Deserialize<SpawnFileJson>(json, _jsonOptions);

        if (spawnFile is null)
        {
            throw new InvalidOperationException($"Failed to deserialize spawn file: {filePath}");
        }

        return Validate(spawnFile, filePath);
    }

    public IReadOnlyList<SpawnEntry> LoadAll(string directoryPath)
    {
        if (!Directory.Exists(directoryPath))
        {
            throw new DirectoryNotFoundException($"Spawns directory not found: {directoryPath}");
        }

        var all = new List<SpawnEntry>();
        foreach (string file in Directory.GetFiles(directoryPath, "*.json"))
        {
            all.AddRange(Load(file));
        }
        return all;
    }

    private static IReadOnlyList<SpawnEntry> Validate(SpawnFileJson spawnFile, string filePath)
    {
        var entries = new List<SpawnEntry>();
        foreach (SpawnEntryJson entry in spawnFile.Spawns)
        {
            if (string.IsNullOrWhiteSpace(entry.CreatureId))
            {
                throw new InvalidDataException($"Spawn entry in {filePath} has empty 'creatureId'.");
            }

            if (entry.X < 0 || entry.Y < 0)
            {
                throw new InvalidDataException($"Spawn entry '{entry.CreatureId}' in {filePath} has negative coordinates.");
            }

            entries.Add(new SpawnEntry(entry.CreatureId, entry.X, entry.Y));
        }

        return entries;
    }
}

internal sealed class SpawnFileJson
{
    public List<SpawnEntryJson> Spawns { get; set; } = [];
}

internal sealed class SpawnEntryJson
{
    public string CreatureId { get; set; } = string.Empty;
    public int X { get; set; }
    public int Y { get; set; }
}
