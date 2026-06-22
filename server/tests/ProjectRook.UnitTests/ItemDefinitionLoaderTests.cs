using FluentAssertions;
using ProjectRook.Game;
using Xunit;

namespace ProjectRook.UnitTests;

public class ItemDefinitionLoaderTests
{
    [Fact]
    public void Load_ValidFile_ReturnsDefinition()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "test-sword",
            "name": "Test Sword",
            "description": "A test sword.",
            "category": "Weapon",
            "weight": 10,
            "stackable": false,
            "maxStack": 1,
            "buyValue": 10,
            "sellValue": 2,
            "equipmentSlot": "MainHand",
            "attack": 5,
            "defense": 0,
            "armor": 0,
            "containerCapacity": 0
        }
        """);

        try
        {
            var loader = new ItemDefinitionLoader();
            ItemDefinition def = loader.Load(tempFile);

            def.Id.Should().Be("test-sword");
            def.Name.Should().Be("Test Sword");
            def.Category.Should().Be(ItemCategory.Weapon);
            def.EquipmentSlot.Should().Be(EquipmentSlot.MainHand);
            def.Attack.Should().Be(5);
            def.Stackable.Should().BeFalse();
            def.IsContainer.Should().BeFalse();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_StackableItem_ReturnsCorrectMaxStack()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "test-coin",
            "name": "Test Coin",
            "category": "Coin",
            "weight": 1,
            "stackable": true,
            "maxStack": 100,
            "buyValue": 1,
            "sellValue": 1,
            "attack": 0,
            "defense": 0,
            "armor": 0,
            "containerCapacity": 0
        }
        """);

        try
        {
            var loader = new ItemDefinitionLoader();
            ItemDefinition def = loader.Load(tempFile);

            def.Stackable.Should().BeTrue();
            def.MaxStack.Should().Be(100);
            def.EquipmentSlot.Should().BeNull();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_ContainerItem_ReturnsContainerCapacity()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "test-backpack",
            "name": "Test Backpack",
            "category": "Container",
            "weight": 20,
            "stackable": false,
            "maxStack": 1,
            "buyValue": 5,
            "sellValue": 1,
            "equipmentSlot": "Backpack",
            "attack": 0,
            "defense": 0,
            "armor": 0,
            "containerCapacity": 20
        }
        """);

        try
        {
            var loader = new ItemDefinitionLoader();
            ItemDefinition def = loader.Load(tempFile);

            def.IsContainer.Should().BeTrue();
            def.ContainerCapacity.Should().Be(20);
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_NonexistentFile_Throws()
    {
        var loader = new ItemDefinitionLoader();
        Action act = () => loader.Load("/nonexistent/item.json");
        act.Should().Throw<FileNotFoundException>();
    }

    [Fact]
    public void Load_EmptyId_Throws()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "",
            "name": "Bad",
            "category": "Weapon",
            "weight": 1,
            "stackable": false,
            "maxStack": 1,
            "buyValue": 1,
            "sellValue": 1,
            "attack": 0,
            "defense": 0,
            "armor": 0,
            "containerCapacity": 0
        }
        """);

        try
        {
            var loader = new ItemDefinitionLoader();
            Action act = () => loader.Load(tempFile);
            act.Should().Throw<InvalidDataException>();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_SellValueGreaterThanBuyValue_Throws()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "bad-item",
            "name": "Bad",
            "category": "Weapon",
            "weight": 1,
            "stackable": false,
            "maxStack": 1,
            "buyValue": 5,
            "sellValue": 10,
            "attack": 0,
            "defense": 0,
            "armor": 0,
            "containerCapacity": 0
        }
        """);

        try
        {
            var loader = new ItemDefinitionLoader();
            Action act = () => loader.Load(tempFile);
            act.Should().Throw<InvalidDataException>();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void LoadAll_LoadsAllJsonFiles()
    {
        string tempDir = Path.Combine(Path.GetTempPath(), "item-tests-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);
        File.WriteAllText(Path.Combine(tempDir, "a.json"), """
        {
            "id": "item-a",
            "name": "A",
            "category": "Weapon",
            "weight": 1,
            "stackable": false,
            "maxStack": 1,
            "buyValue": 1,
            "sellValue": 1,
            "attack": 0,
            "defense": 0,
            "armor": 0,
            "containerCapacity": 0
        }
        """);
        File.WriteAllText(Path.Combine(tempDir, "b.json"), """
        {
            "id": "item-b",
            "name": "B",
            "category": "Coin",
            "weight": 1,
            "stackable": true,
            "maxStack": 100,
            "buyValue": 1,
            "sellValue": 1,
            "attack": 0,
            "defense": 0,
            "armor": 0,
            "containerCapacity": 0
        }
        """);

        try
        {
            var loader = new ItemDefinitionLoader();
            Dictionary<string, ItemDefinition> defs = loader.LoadAll(tempDir);

            defs.Should().HaveCount(2);
            defs.Should().ContainKey("item-a");
            defs.Should().ContainKey("item-b");
        }
        finally
        {
            Directory.Delete(tempDir, recursive: true);
        }
    }
}
