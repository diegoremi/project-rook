using System.Text.Json;
using ProjectRook.Game.Skills;

namespace ProjectRook.Game;

public sealed class ItemDefinitionLoader
{
    private readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    public ItemDefinition Load(string filePath)
    {
        if (!File.Exists(filePath))
        {
            throw new FileNotFoundException($"Item definition file not found: {filePath}", filePath);
        }

        string json = File.ReadAllText(filePath);
        ItemDefinitionJson? def = JsonSerializer.Deserialize<ItemDefinitionJson>(json, _jsonOptions);

        if (def is null)
        {
            throw new InvalidOperationException($"Failed to deserialize item definition: {filePath}");
        }

        Validate(def, filePath);

        EquipmentSlot? slot = ParseEquipmentSlot(def.EquipmentSlot, def.Id, filePath);

        ItemCategory category = ParseCategory(def.Category, def.Id, filePath);

        SkillType? weaponSkill = ParseWeaponSkill(def.WeaponSkill, def.Id, filePath, category);

        return new ItemDefinition(
            def.Id,
            def.Name,
            def.Description ?? string.Empty,
            category,
            def.Weight,
            def.Stackable,
            def.MaxStack,
            def.BuyValue,
            def.SellValue,
            slot,
            def.Attack,
            def.Defense,
            def.Armor,
            def.ContainerCapacity,
            weaponSkill);
    }

    public Dictionary<string, ItemDefinition> LoadAll(string directoryPath)
    {
        if (!Directory.Exists(directoryPath))
        {
            throw new DirectoryNotFoundException($"Item definitions directory not found: {directoryPath}");
        }

        var definitions = new Dictionary<string, ItemDefinition>();
        foreach (string file in Directory.GetFiles(directoryPath, "*.json"))
        {
            ItemDefinition def = Load(file);
            definitions[def.Id] = def;
        }

        return definitions;
    }

    private static void Validate(ItemDefinitionJson def, string filePath)
    {
        if (string.IsNullOrWhiteSpace(def.Id))
        {
            throw new InvalidDataException($"Item definition in {filePath} has empty 'id'.");
        }

        if (string.IsNullOrWhiteSpace(def.Name))
        {
            throw new InvalidDataException($"Item definition '{def.Id}' in {filePath} has empty 'name'.");
        }

        if (def.Weight < 0)
        {
            throw new InvalidDataException($"Item definition '{def.Id}' in {filePath} has negative 'weight'.");
        }

        if (def.MaxStack <= 0)
        {
            throw new InvalidDataException($"Item definition '{def.Id}' in {filePath} has non-positive 'maxStack'.");
        }

        if (def.BuyValue < 0)
        {
            throw new InvalidDataException($"Item definition '{def.Id}' in {filePath} has negative 'buyValue'.");
        }

        if (def.SellValue < 0)
        {
            throw new InvalidDataException($"Item definition '{def.Id}' in {filePath} has negative 'sellValue'.");
        }

        if (def.SellValue > def.BuyValue)
        {
            throw new InvalidDataException($"Item definition '{def.Id}' in {filePath} has sellValue greater than buyValue.");
        }

        if (def.Attack < 0)
        {
            throw new InvalidDataException($"Item definition '{def.Id}' in {filePath} has negative 'attack'.");
        }

        if (def.Defense < 0)
        {
            throw new InvalidDataException($"Item definition '{def.Id}' in {filePath} has negative 'defense'.");
        }

        if (def.Armor < 0)
        {
            throw new InvalidDataException($"Item definition '{def.Id}' in {filePath} has negative 'armor'.");
        }

        if (def.ContainerCapacity < 0)
        {
            throw new InvalidDataException($"Item definition '{def.Id}' in {filePath} has negative 'containerCapacity'.");
        }

        if (def.Stackable && def.MaxStack <= 1)
        {
            throw new InvalidDataException($"Item definition '{def.Id}' in {filePath} is stackable but maxStack is not greater than 1.");
        }
    }

    private static EquipmentSlot? ParseEquipmentSlot(string? value, string itemId, string filePath)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        return value.ToLowerInvariant() switch
        {
            "head" => EquipmentSlot.Head,
            "armor" => EquipmentSlot.Armor,
            "legs" => EquipmentSlot.Legs,
            "feet" => EquipmentSlot.Feet,
            "mainhand" => EquipmentSlot.MainHand,
            "offhand" => EquipmentSlot.OffHand,
            "backpack" => EquipmentSlot.Backpack,
            _ => throw new InvalidDataException(
                $"Item definition '{itemId}' in {filePath} has unknown equipmentSlot '{value}'."),
        };
    }

    private static ItemCategory ParseCategory(string value, string itemId, string filePath)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            throw new InvalidDataException($"Item definition '{itemId}' in {filePath} has empty 'category'.");
        }

        return value.ToLowerInvariant() switch
        {
            "weapon" => ItemCategory.Weapon,
            "shield" => ItemCategory.Shield,
            "armor" => ItemCategory.Armor,
            "helmet" => ItemCategory.Helmet,
            "legs" => ItemCategory.Legs,
            "boots" => ItemCategory.Boots,
            "consumable" => ItemCategory.Consumable,
            "coin" => ItemCategory.Coin,
            "container" => ItemCategory.Container,
            "questitem" => ItemCategory.QuestItem,
            "miscellaneous" => ItemCategory.Miscellaneous,
            _ => throw new InvalidDataException(
                $"Item definition '{itemId}' in {filePath} has unknown category '{value}'."),
        };
    }

    private static SkillType? ParseWeaponSkill(string? value, string itemId, string filePath, ItemCategory category)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        if (!Enum.TryParse<SkillType>(value, ignoreCase: true, out SkillType skill))
        {
            throw new InvalidDataException(
                $"Item definition '{itemId}' in {filePath} has unknown weaponSkill '{value}'.");
        }

        if (category != ItemCategory.Weapon)
        {
            throw new InvalidDataException(
                $"Item definition '{itemId}' in {filePath} sets weaponSkill but is not a Weapon.");
        }

        return skill;
    }
}

internal sealed class ItemDefinitionJson
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Category { get; set; } = string.Empty;
    public int Weight { get; set; }
    public bool Stackable { get; set; }
    public int MaxStack { get; set; } = 1;
    public int BuyValue { get; set; }
    public int SellValue { get; set; }
    public string? EquipmentSlot { get; set; }
    public int Attack { get; set; }
    public int Defense { get; set; }
    public int Armor { get; set; }
    public int ContainerCapacity { get; set; }
    public string? WeaponSkill { get; set; }
}
