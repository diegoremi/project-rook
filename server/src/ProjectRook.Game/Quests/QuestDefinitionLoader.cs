using System.Text.Json;
using ProjectRook.Game.Currency;

namespace ProjectRook.Game.Quests;

public sealed class QuestDefinitionLoader
{
    private readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    public QuestDefinition Load(string filePath)
    {
        if (!File.Exists(filePath))
        {
            throw new FileNotFoundException($"Quest definition file not found: {filePath}", filePath);
        }

        string json = File.ReadAllText(filePath);
        QuestDefinitionJson? def = JsonSerializer.Deserialize<QuestDefinitionJson>(json, _jsonOptions);

        if (def is null)
        {
            throw new InvalidOperationException($"Failed to deserialize quest definition: {filePath}");
        }

        Validate(def, filePath);

        var objectives = def.Objectives?
            .Select(o => new QuestObjectiveDefinition(
                o.Id,
                o.Description ?? string.Empty,
                ParseObjectiveType(o.Type),
                o.ItemId ?? string.Empty,
                o.RequiredQuantity))
            .ToList() ?? new List<QuestObjectiveDefinition>();

        var rewards = def.Rewards?
            .Select(r =>
            {
                QuestRewardType type = ParseRewardType(r.Type);
                if (type == QuestRewardType.Coin)
                {
                    string coinItem = ResolveCoinItemId(r.Denomination);
                    return new QuestRewardDefinition(QuestRewardType.Item, coinItem, r.Quantity);
                }
                int amount = type == QuestRewardType.Experience
                    ? (r.Amount > 0 ? r.Amount : r.Quantity)
                    : r.Quantity;
                return new QuestRewardDefinition(type, r.ItemId ?? string.Empty, amount);
            })
            .ToList() ?? new List<QuestRewardDefinition>();

        var unlocks = def.Unlocks?
            .Select(u => new QuestUnlockDefinition(
                ParseUnlockType(u.Type),
                u.DoorId ?? string.Empty))
            .ToList() ?? new List<QuestUnlockDefinition>();

        var prerequisites = def.Prerequisites?
            .Select(p => new QuestPrerequisiteDefinition(
                ParsePrerequisiteType(p.Type),
                ResolvePrerequisiteTarget(p),
                p.Reason ?? string.Empty))
            .ToList();

        return new QuestDefinition(
            def.Id,
            def.Name,
            def.Description ?? string.Empty,
            def.GiverNpcId ?? string.Empty,
            def.TurnInNpcId ?? def.GiverNpcId ?? string.Empty,
            objectives,
            rewards,
            unlocks,
            prerequisites);
    }

    public Dictionary<string, QuestDefinition> LoadAll(string directoryPath)
    {
        if (!Directory.Exists(directoryPath))
        {
            throw new DirectoryNotFoundException($"Quest definitions directory not found: {directoryPath}");
        }

        var definitions = new Dictionary<string, QuestDefinition>();
        foreach (string file in Directory.GetFiles(directoryPath, "*.json"))
        {
            QuestDefinition def = Load(file);
            definitions[def.Id] = def;
        }

        return definitions;
    }

    private static void Validate(QuestDefinitionJson def, string filePath)
    {
        if (string.IsNullOrWhiteSpace(def.Id))
        {
            throw new InvalidDataException($"Quest definition in {filePath} has empty 'id'.");
        }

        if (string.IsNullOrWhiteSpace(def.Name))
        {
            throw new InvalidDataException($"Quest definition '{def.Id}' in {filePath} has empty 'name'.");
        }

        if (string.IsNullOrWhiteSpace(def.GiverNpcId))
        {
            throw new InvalidDataException($"Quest definition '{def.Id}' in {filePath} has empty 'giverNpcId'.");
        }

        if (def.Objectives is null || def.Objectives.Count == 0)
        {
            throw new InvalidDataException($"Quest definition '{def.Id}' in {filePath} has no objectives.");
        }

        foreach (QuestObjectiveJson obj in def.Objectives)
        {
            if (string.IsNullOrWhiteSpace(obj.Id))
            {
                throw new InvalidDataException($"Quest '{def.Id}' in {filePath} has an objective with empty 'id'.");
            }
            if (string.IsNullOrWhiteSpace(obj.ItemId))
            {
                throw new InvalidDataException($"Quest '{def.Id}' objective '{obj.Id}' in {filePath} has empty 'itemId'.");
            }
            if (obj.RequiredQuantity <= 0)
            {
                throw new InvalidDataException($"Quest '{def.Id}' objective '{obj.Id}' in {filePath} has non-positive 'requiredQuantity'.");
            }
        }

        foreach (QuestRewardJson reward in def.Rewards ?? new List<QuestRewardJson>())
        {
            if (reward.Type.Equals("Item", StringComparison.OrdinalIgnoreCase)
                && string.IsNullOrWhiteSpace(reward.ItemId))
            {
                throw new InvalidDataException($"Quest '{def.Id}' Item reward in {filePath} has empty 'itemId'.");
            }
            if (reward.Quantity <= 0 && reward.Type.Equals("Item", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidDataException($"Quest '{def.Id}' Item reward in {filePath} has non-positive 'quantity'.");
            }
        }

        foreach (QuestPrerequisiteJson prereq in def.Prerequisites ?? new List<QuestPrerequisiteJson>())
        {
            QuestPrerequisiteType prereqType = ParsePrerequisiteType(prereq.Type);
            string target = ResolvePrerequisiteTarget(prereq);
            if (string.IsNullOrWhiteSpace(target))
            {
                throw new InvalidDataException($"Quest '{def.Id}' prerequisite in {filePath} has empty target id.");
            }
            if (prereqType == QuestPrerequisiteType.Quest
                && string.Equals(target, def.Id, StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidDataException(
                    $"Quest '{def.Id}' in {filePath} cannot list itself as a prerequisite.");
            }
            if (string.IsNullOrWhiteSpace(prereq.Reason))
            {
                throw new InvalidDataException(
                    $"Quest '{def.Id}' prerequisite targeting '{target}' in {filePath} has empty 'reason'.");
            }
        }
    }

    private static QuestObjectiveType ParseObjectiveType(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return QuestObjectiveType.CollectItem;
        }
        if (raw.Equals("CollectItem", StringComparison.OrdinalIgnoreCase))
        {
            return QuestObjectiveType.CollectItem;
        }
        throw new InvalidDataException($"Unknown quest objective type: '{raw}'.");
    }

    private static QuestRewardType ParseRewardType(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return QuestRewardType.Item;
        }
        if (raw.Equals("Item", StringComparison.OrdinalIgnoreCase))
        {
            return QuestRewardType.Item;
        }
        if (raw.Equals("Experience", StringComparison.OrdinalIgnoreCase))
        {
            return QuestRewardType.Experience;
        }
        if (raw.Equals("Coin", StringComparison.OrdinalIgnoreCase))
        {
            return QuestRewardType.Coin;
        }
        throw new InvalidDataException($"Unknown quest reward type: '{raw}'.");
    }

    private static string ResolveCoinItemId(string? denomination)
    {
        if (string.IsNullOrWhiteSpace(denomination))
        {
            return ProjectRook.Game.Currency.Coin.Copper;
        }
        return denomination.Trim().ToLowerInvariant() switch
        {
            "copper" or "c" => ProjectRook.Game.Currency.Coin.Copper,
            "silver" or "s" => ProjectRook.Game.Currency.Coin.Silver,
            "gold" or "g" => ProjectRook.Game.Currency.Coin.Gold,
            "platinum" or "p" => ProjectRook.Game.Currency.Coin.Platinum,
            _ => throw new InvalidDataException($"Unknown coin denomination: '{denomination}'."),
        };
    }

    private static QuestUnlockType ParseUnlockType(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return QuestUnlockType.Door;
        }
        if (raw.Equals("Door", StringComparison.OrdinalIgnoreCase))
        {
            return QuestUnlockType.Door;
        }
        throw new InvalidDataException($"Unknown quest unlock type: '{raw}'.");
    }

    private static QuestPrerequisiteType ParsePrerequisiteType(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            throw new InvalidDataException("Quest prerequisite has empty 'type'.");
        }
        if (raw.Equals("Door", StringComparison.OrdinalIgnoreCase))
        {
            return QuestPrerequisiteType.Door;
        }
        if (raw.Equals("Quest", StringComparison.OrdinalIgnoreCase))
        {
            return QuestPrerequisiteType.Quest;
        }
        throw new InvalidDataException($"Unknown quest prerequisite type: '{raw}'.");
    }

    private static string ResolvePrerequisiteTarget(QuestPrerequisiteJson prereq)
    {
        if (!string.IsNullOrWhiteSpace(prereq.DoorId))
        {
            return prereq.DoorId;
        }
        if (!string.IsNullOrWhiteSpace(prereq.QuestId))
        {
            return prereq.QuestId;
        }
        return string.Empty;
    }
}

internal sealed class QuestDefinitionJson
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? GiverNpcId { get; set; }
    public string? TurnInNpcId { get; set; }
    public List<QuestObjectiveJson>? Objectives { get; set; }
    public List<QuestRewardJson>? Rewards { get; set; }
    public List<QuestUnlockJson>? Unlocks { get; set; }
    public List<QuestPrerequisiteJson>? Prerequisites { get; set; }
}

internal sealed class QuestObjectiveJson
{
    public string Id { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Type { get; set; }
    public string? ItemId { get; set; }
    public int RequiredQuantity { get; set; }
}

internal sealed class QuestRewardJson
{
    public string Type { get; set; } = string.Empty;
    public string? ItemId { get; set; }
    public int Quantity { get; set; }
    public int Amount { get; set; }
    public string? Denomination { get; set; }
}

internal sealed class QuestUnlockJson
{
    public string Type { get; set; } = string.Empty;
    public string? DoorId { get; set; }
}

internal sealed class QuestPrerequisiteJson
{
    public string Type { get; set; } = string.Empty;
    public string? DoorId { get; set; }
    public string? QuestId { get; set; }
    public string? Reason { get; set; }
}
