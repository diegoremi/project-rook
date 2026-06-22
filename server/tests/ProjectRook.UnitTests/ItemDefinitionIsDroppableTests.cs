using FluentAssertions;
using ProjectRook.Game;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class ItemDefinitionIsDroppableTests
{
    [Fact]
    public void Stackable_consumable_is_droppable()
    {
        ItemDefinition def = MakeDef(ItemCategory.Consumable, stackable: true, equipmentSlot: null);
        def.IsDroppable.Should().BeTrue();
    }

    [Fact]
    public void Equippable_weapon_is_droppable()
    {
        ItemDefinition def = MakeDef(ItemCategory.Weapon, stackable: false, equipmentSlot: EquipmentSlot.MainHand);
        def.IsDroppable.Should().BeTrue();
    }

    [Fact]
    public void Stackable_coin_is_droppable()
    {
        ItemDefinition def = MakeDef(ItemCategory.Coin, stackable: true, equipmentSlot: null);
        def.IsDroppable.Should().BeTrue();
    }

    [Fact]
    public void Container_is_not_droppable()
    {
        ItemDefinition def = MakeDef(ItemCategory.Container, stackable: false, equipmentSlot: EquipmentSlot.Backpack, containerCapacity: 20);
        def.IsDroppable.Should().BeFalse();
    }

    [Fact]
    public void Quest_item_is_not_droppable()
    {
        ItemDefinition def = MakeDef(ItemCategory.QuestItem, stackable: true, equipmentSlot: null);
        def.IsDroppable.Should().BeFalse();
    }

    [Fact]
    public void Non_stackable_misc_is_not_droppable()
    {
        ItemDefinition def = MakeDef(ItemCategory.Miscellaneous, stackable: false, equipmentSlot: null);
        def.IsDroppable.Should().BeFalse();
    }

    private static ItemDefinition MakeDef(
        ItemCategory category,
        bool stackable,
        EquipmentSlot? equipmentSlot,
        int containerCapacity = 0)
    {
        return new ItemDefinition(
            Id: "test-item",
            Name: "Test",
            Description: "",
            Category: category,
            Weight: 0,
            Stackable: stackable,
            MaxStack: stackable ? 100 : 1,
            BuyValue: 0,
            SellValue: 0,
            EquipmentSlot: equipmentSlot,
            Attack: 0,
            Defense: 0,
            Armor: 0,
            ContainerCapacity: containerCapacity);
    }
}
