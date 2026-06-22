using FluentAssertions;
using ProjectRook.Game;
using Xunit;

namespace ProjectRook.UnitTests;

public class LootGeneratorTests
{
    private static readonly ItemDefinition Shell = new(
        "beetle-shell", "Beetle Shell", "", ItemCategory.QuestItem,
        2, true, 100, 0, 0, null, 0, 0, 0, 0);

    private static readonly ItemDefinition Coin = new(
        "copper-coin", "Copper Coin", "", ItemCategory.Coin,
        1, true, 100, 1, 1, null, 0, 0, 0, 0);

    private static readonly ItemDefinition Silver = new(
        "silver-coin", "Silver Coin", "", ItemCategory.Coin,
        1, true, 100, 1, 1, null, 0, 0, 0, 0);

    private static readonly ItemDefinition Gold = new(
        "gold-coin", "Gold Coin", "", ItemCategory.Coin,
        1, true, 100, 1, 1, null, 0, 0, 0, 0);

    private static Dictionary<string, ItemDefinition> CreateDefinitions()
    {
        return new() { ["beetle-shell"] = Shell, ["copper-coin"] = Coin, ["silver-coin"] = Silver, ["gold-coin"] = Gold };
    }

    private static LootTable CreateTable(params LootEntry[] entries)
    {
        return new LootTable("test-table", entries);
    }

    [Fact]
    public void Generate_NullTableId_ReturnsEmpty()
    {
        var defs = CreateDefinitions();
        var tables = new Dictionary<string, LootTable>();
        var generator = new LootGenerator(tables, defs);
        var random = new FakeRandom();

        var loot = generator.Generate(null, random);

        loot.Should().BeEmpty();
    }

    [Fact]
    public void Generate_UnknownTableId_ReturnsEmpty()
    {
        var defs = CreateDefinitions();
        var tables = new Dictionary<string, LootTable>();
        var generator = new LootGenerator(tables, defs);
        var random = new FakeRandom();

        var loot = generator.Generate("unknown", random);

        loot.Should().BeEmpty();
    }

    [Fact]
    public void Generate_ProbabilityRollSucceeds_ReturnsItem()
    {
        var defs = CreateDefinitions();
        var table = CreateTable(new LootEntry("beetle-shell", 0.8, 1, 2));
        var tables = new Dictionary<string, LootTable> { ["test-table"] = table };
        var generator = new LootGenerator(tables, defs);
        var random = new FakeRandom().WithDoubles(0.5);

        var loot = generator.Generate("test-table", random);

        loot.Should().HaveCount(1);
        loot[0].ItemId.Should().Be("beetle-shell");
        loot[0].Quantity.Should().BeGreaterThanOrEqualTo(1);
    }

    [Fact]
    public void Generate_ProbabilityRollFails_ReturnsEmpty()
    {
        var defs = CreateDefinitions();
        var table = CreateTable(new LootEntry("beetle-shell", 0.3, 1, 2));
        var tables = new Dictionary<string, LootTable> { ["test-table"] = table };
        var generator = new LootGenerator(tables, defs);
        var random = new FakeRandom().WithDoubles(0.9);

        var loot = generator.Generate("test-table", random);

        loot.Should().BeEmpty();
    }

    [Fact]
    public void Generate_MultipleEntries_RollsEachIndependently()
    {
        var defs = CreateDefinitions();
        var table = CreateTable(
            new LootEntry("beetle-shell", 1.0, 1, 1),
            new LootEntry("copper-coin", 1.0, 3, 5));
        var tables = new Dictionary<string, LootTable> { ["test-table"] = table };
        var generator = new LootGenerator(tables, defs);
        var random = new FakeRandom(2).WithDoubles(0.0, 0.0);

        var loot = generator.Generate("test-table", random);

        loot.Should().HaveCount(2);
        loot.Should().Contain(l => l.ItemId == "beetle-shell" && l.Quantity == 1);
        loot.Should().Contain(l => l.ItemId == "copper-coin" && l.Quantity >= 3 && l.Quantity <= 5);
    }

    [Fact]
    public void Generate_QuantityInRange_ReturnsMinWhenRandomReturnsMin()
    {
        var defs = CreateDefinitions();
        var table = CreateTable(new LootEntry("copper-coin", 1.0, 2, 6));
        var tables = new Dictionary<string, LootTable> { ["test-table"] = table };
        var generator = new LootGenerator(tables, defs);
        var random = new FakeRandom(0).WithDoubles(0.0);

        var loot = generator.Generate("test-table", random);

        loot.Should().HaveCount(1);
        loot[0].Quantity.Should().Be(2);
    }

    [Fact]
    public void Generate_UnknownItemId_SkipsEntry()
    {
        var defs = CreateDefinitions();
        var table = CreateTable(
            new LootEntry("nonexistent-item", 1.0, 1, 1),
            new LootEntry("beetle-shell", 1.0, 1, 1));
        var tables = new Dictionary<string, LootTable> { ["test-table"] = table };
        var generator = new LootGenerator(tables, defs);
        var random = new FakeRandom().WithDoubles(0.0, 0.0);

        var loot = generator.Generate("test-table", random);

        loot.Should().HaveCount(1);
        loot[0].ItemId.Should().Be("beetle-shell");
    }

    [Fact]
    public void PickCoinForLevel_returns_copper_for_low_levels()
    {
        LootGenerator.PickCoinForLevel(1).Should().Be("copper-coin");
        LootGenerator.PickCoinForLevel(2).Should().Be("copper-coin");
    }

    [Fact]
    public void PickCoinForLevel_returns_silver_for_mid_levels()
    {
        LootGenerator.PickCoinForLevel(3).Should().Be("silver-coin");
        LootGenerator.PickCoinForLevel(4).Should().Be("silver-coin");
        LootGenerator.PickCoinForLevel(5).Should().Be("silver-coin");
        LootGenerator.PickCoinForLevel(6).Should().Be("silver-coin");
    }

    [Fact]
    public void PickCoinForLevel_returns_gold_for_high_levels()
    {
        LootGenerator.PickCoinForLevel(7).Should().Be("gold-coin");
        LootGenerator.PickCoinForLevel(8).Should().Be("gold-coin");
    }

    [Fact]
    public void Generate_with_coin_type_uses_creature_level()
    {
        var defs = CreateDefinitions();
        var table = CreateTable(
            new LootEntry("copper-coin", 1.0, 1, 1, LootEntryType.Coin));
        var tables = new Dictionary<string, LootTable> { ["test-table"] = table };
        var generator = new LootGenerator(tables, defs);
        var random = new FakeRandom().WithDoubles(0.0);

        var lootForLowLevel = generator.Generate("test-table", 2, random);
        var lootForMidLevel = generator.Generate("test-table", 5, random);
        var lootForHighLevel = generator.Generate("test-table", 8, random);

        lootForLowLevel.Should().ContainSingle().Which.ItemId.Should().Be("copper-coin");
        lootForMidLevel.Should().ContainSingle().Which.ItemId.Should().Be("silver-coin");
        lootForHighLevel.Should().ContainSingle().Which.ItemId.Should().Be("gold-coin");
    }
}
