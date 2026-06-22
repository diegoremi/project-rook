using FluentAssertions;
using ProjectRook.Game;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class CharacterInventorySerializerTests
{
    private static Dictionary<string, ItemDefinition> CreateDefinitions()
    {
        return new Dictionary<string, ItemDefinition>
        {
            ["worn-backpack"] = new(
                "worn-backpack", "Worn Backpack", "", ItemCategory.Container,
                20, false, 1, 5, 1, EquipmentSlot.Backpack, 0, 0, 0, 20),
            ["rusty-sword"] = new(
                "rusty-sword", "Rusty Sword", "", ItemCategory.Weapon,
                5, false, 1, 10, 5, EquipmentSlot.MainHand, 5, 0, 0, 0),
            ["copper-coin"] = new(
                "copper-coin", "Copper Coin", "", ItemCategory.Coin,
                0, true, 100, 1, 0, null, 0, 0, 0, 0),
        };
    }

    [Fact]
    public void CreateStartingSnapshot_equips_worn_backpack_with_capacity()
    {
        CharacterInventorySnapshot snapshot = CharacterInventorySerializer.CreateStartingSnapshot("worn-backpack", 20);

        snapshot.BackpackItemId.Should().Be("worn-backpack");
        snapshot.BackpackCapacity.Should().Be(20);
        snapshot.Backpack.Should().HaveCount(20);
        snapshot.Backpack.Should().AllSatisfy(slot => slot.Should().BeNull());
        snapshot.Equipment[EquipmentSlot.Backpack.ToString()].Should().NotBeNull();
    }

    [Fact]
    public void Serialize_then_Deserialize_round_trips_equipment_and_backpack()
    {
        var inventory = new Inventory(CreateDefinitions());
        inventory.EquipBackpack(new ItemStack("worn-backpack", 1));
        inventory.Backpack.AddItem("copper-coin", 5, CreateDefinitions());

        CharacterInventorySnapshot capture = CharacterInventorySerializer.Capture(inventory);
        (string equipmentJson, string backpackJson) = CharacterInventorySerializer.Serialize(capture);
        CharacterInventorySnapshot restored = CharacterInventorySerializer.Deserialize(equipmentJson, backpackJson);

        restored.BackpackItemId.Should().Be(capture.BackpackItemId);
        restored.BackpackCapacity.Should().Be(capture.BackpackCapacity);
        restored.Backpack.Should().HaveCount(capture.Backpack.Count);
        restored.Equipment[EquipmentSlot.Backpack.ToString()].Should().NotBeNull();
    }

    [Fact]
    public void Restore_after_serialize_recreates_inventory()
    {
        var source = new Inventory(CreateDefinitions());
        source.EquipBackpack(new ItemStack("worn-backpack", 1));
        source.Backpack.AddItem("copper-coin", 12, CreateDefinitions());

        CharacterInventorySnapshot snapshot = CharacterInventorySerializer.Capture(source);
        (string equipmentJson, string backpackJson) = CharacterInventorySerializer.Serialize(snapshot);

        var dest = new Inventory(CreateDefinitions());
        CharacterInventorySnapshot restored = CharacterInventorySerializer.Deserialize(equipmentJson, backpackJson);
        CharacterInventorySerializer.Restore(dest, restored);

        dest.Backpack.ContainerItemId.Should().Be("worn-backpack");
        dest.Backpack.Capacity.Should().Be(20);
        dest.Backpack.GetAllSlots().Should().HaveCount(20);

        ItemStack? stack = dest.Backpack.GetAllSlots().FirstOrDefault(s => s is not null);
        stack.Should().NotBeNull();
        stack!.ItemId.Should().Be("copper-coin");
        stack.Quantity.Should().Be(12);
    }

    [Fact]
    public void Deserialize_handles_empty_strings()
    {
        CharacterInventorySnapshot snapshot = CharacterInventorySerializer.Deserialize("", "");

        snapshot.Equipment.Should().NotBeNull();
        snapshot.Backpack.Should().NotBeNull();
    }

    [Fact]
    public void Restore_from_empty_snapshot_keeps_inventory_empty()
    {
        var dest = new Inventory(CreateDefinitions());
        var empty = new CharacterInventorySnapshot();

        CharacterInventorySerializer.Restore(dest, empty);

        dest.Backpack.Capacity.Should().Be(0);
    }
}
