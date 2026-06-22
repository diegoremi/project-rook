using System.Text.Json;
using ProjectRook.Domain;

namespace ProjectRook.Api.MapLoading;

public sealed record NpcPlacement(string NpcId, Position Position);

public sealed class TiledMap
{
    public GameMap GameMap { get; }
    public IReadOnlyList<NpcPlacement> Npcs { get; }
    public IReadOnlyList<DoorPlacement> Doors { get; }

    public TiledMap(GameMap gameMap, IReadOnlyList<NpcPlacement> npcs, IReadOnlyList<DoorPlacement> doors)
    {
        GameMap = gameMap;
        Npcs = npcs;
        Doors = doors;
    }
}

public sealed class TiledMapLoader
{
    private readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    public TiledMap Load(string filePath)
    {
        if (!File.Exists(filePath))
        {
            throw new FileNotFoundException($"Map file not found: {filePath}", filePath);
        }

        string json = File.ReadAllText(filePath);
        TiledMapJson? tiled = JsonSerializer.Deserialize<TiledMapJson>(json, _jsonOptions);

        if (tiled is null)
        {
            throw new InvalidOperationException("Failed to deserialize map file.");
        }

        TiledLayerJson? groundLayer = tiled.Layers
            .FirstOrDefault(l => l.Type == "tilelayer" && l.Name == "Ground");

        if (groundLayer is null)
        {
            throw new InvalidOperationException("Map is missing the 'Ground' tile layer.");
        }

        TiledLayerJson? objectLayer = tiled.Layers
            .FirstOrDefault(l => l.Type == "objectgroup" && l.Name == "Objects");

        Position spawnPosition = objectLayer is not null
            ? ExtractSpawnPosition(objectLayer, tiled.TileWidth, tiled.TileHeight)
            : new Position(0, 0);

        HashSet<int> solidTileGids = ExtractSolidTileGids(tiled.Tilesets);

        var solid = new bool[tiled.Width, tiled.Height];

        for (int y = 0; y < tiled.Height; y++)
        {
            for (int x = 0; x < tiled.Width; x++)
            {
                int index = y * tiled.Width + x;
                int tileGid = groundLayer.Data[index];
                solid[x, y] = solidTileGids.Contains(tileGid);
            }
        }

        GameMap gameMap = new(tiled.Width, tiled.Height, solid, spawnPosition);
        IReadOnlyList<NpcPlacement> npcs = objectLayer is not null
            ? ExtractNpcPlacements(objectLayer, tiled.TileWidth, tiled.TileHeight)
            : Array.Empty<NpcPlacement>();

        IReadOnlyList<DoorPlacement> doors = objectLayer is not null
            ? ExtractDoorPlacements(objectLayer, tiled.TileWidth, tiled.TileHeight)
            : Array.Empty<DoorPlacement>();

        return new TiledMap(gameMap, npcs, doors);
    }

    private static Position ExtractSpawnPosition(TiledLayerJson objectLayer, int tileWidth, int tileHeight)
    {
        TiledObjectJson? spawn = objectLayer.Objects
            .FirstOrDefault(o => o.Type == "spawn" || o.Name == "Spawn");

        if (spawn is null)
        {
            return new Position(0, 0);
        }

        int tileX = (int)(spawn.X / tileWidth);
        int tileY = (int)(spawn.Y / tileHeight);
        return new Position(tileX, tileY);
    }

    private static IReadOnlyList<NpcPlacement> ExtractNpcPlacements(
        TiledLayerJson objectLayer,
        int tileWidth,
        int tileHeight)
    {
        var placements = new List<NpcPlacement>();
        foreach (TiledObjectJson obj in objectLayer.Objects)
        {
            if (!string.Equals(obj.Type, "npc", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            string? npcId = ResolveStringProperty(obj, "npcId");
            if (string.IsNullOrWhiteSpace(npcId))
            {
                throw new InvalidDataException(
                    $"NPC object at ({obj.X}, {obj.Y}) is missing required 'npcId' property.");
            }

            int tileX = (int)(obj.X / tileWidth);
            int tileY = (int)(obj.Y / tileHeight);
            placements.Add(new NpcPlacement(npcId, new Position(tileX, tileY)));
        }
        return placements;
    }

    private static IReadOnlyList<DoorPlacement> ExtractDoorPlacements(
        TiledLayerJson objectLayer,
        int tileWidth,
        int tileHeight)
    {
        var placements = new List<DoorPlacement>();
        foreach (TiledObjectJson obj in objectLayer.Objects)
        {
            if (!string.Equals(obj.Type, "door", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            string? doorId = ResolveStringProperty(obj, "doorId");
            if (string.IsNullOrWhiteSpace(doorId))
            {
                throw new InvalidDataException(
                    $"Door object at ({obj.X}, {obj.Y}) is missing required 'doorId' property.");
            }

            int tileX = (int)(obj.X / tileWidth);
            int tileY = (int)(obj.Y / tileHeight);
            placements.Add(new DoorPlacement(doorId, new Position(tileX, tileY), obj.Name));
        }
        return placements;
    }

    private static string? ResolveStringProperty(TiledObjectJson obj, string propertyName)
    {
        if (obj.Properties is null)
        {
            return null;
        }

        TiledPropertyJson? prop = obj.Properties
            .FirstOrDefault(p => string.Equals(p.Name, propertyName, StringComparison.Ordinal));

        if (prop is null)
        {
            return null;
        }

        if (prop.Value is string s)
        {
            return s;
        }

        if (prop.Value is JsonElement je && je.ValueKind == JsonValueKind.String)
        {
            return je.GetString();
        }

        return prop.Value?.ToString();
    }

    private static HashSet<int> ExtractSolidTileGids(List<TiledTilesetJson> tilesets)
    {
        var solidGids = new HashSet<int>();

        foreach (TiledTilesetJson tileset in tilesets)
        {
            if (tileset.Tiles is null)
            {
                continue;
            }

            foreach (TiledTileJson tile in tileset.Tiles)
            {
                if (tile.Properties is null)
                {
                    continue;
                }

                bool isSolid = tile.Properties
                    .Any(p => p.Name == "solid" && IsBooleanTrue(p.Value));

                if (isSolid)
                {
                    int gid = tileset.FirstGid + tile.Id;
                    solidGids.Add(gid);
                }
            }
        }

        return solidGids;
    }

    private static bool IsBooleanTrue(object? value)
    {
        if (value is bool b)
        {
            return b;
        }

        if (value is JsonElement je && je.ValueKind == JsonValueKind.True)
        {
            return true;
        }

        return false;
    }
}

internal sealed class TiledMapJson
{
    public int Width { get; set; }
    public int Height { get; set; }
    public int TileWidth { get; set; }
    public int TileHeight { get; set; }
    public List<TiledLayerJson> Layers { get; set; } = [];
    public List<TiledTilesetJson> Tilesets { get; set; } = [];
}

internal sealed class TiledLayerJson
{
    public string Name { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public int Width { get; set; }
    public int Height { get; set; }
    public List<int> Data { get; set; } = [];
    public List<TiledObjectJson> Objects { get; set; } = [];
}

internal sealed class TiledObjectJson
{
    public string Name { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public double X { get; set; }
    public double Y { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public List<TiledPropertyJson>? Properties { get; set; }
}

internal sealed class TiledTilesetJson
{
    public int FirstGid { get; set; }
    public List<TiledTileJson>? Tiles { get; set; }
}

internal sealed class TiledTileJson
{
    public int Id { get; set; }
    public List<TiledPropertyJson>? Properties { get; set; }
}

internal sealed class TiledPropertyJson
{
    public string Name { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public object? Value { get; set; }
}
