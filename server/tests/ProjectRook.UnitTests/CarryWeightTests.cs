using FluentAssertions;
using ProjectRook.Game;
using ProjectRook.Game.Progression;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class CarryWeightTests
{
    private static readonly ItemDefinition Coin = new(
        "copper-coin", "Copper Coin", "", ItemCategory.Coin,
        1, true, 100, 1, 1, null, 0, 0, 0, 0);

    private static readonly ItemDefinition Shell = new(
        "beetle-shell", "Beetle Shell", "", ItemCategory.QuestItem,
        2, true, 100, 0, 0, null, 0, 0, 0, 0);

    private static readonly ItemDefinition Sword = new(
        "rusty-sword", "Rusty Sword", "", ItemCategory.Weapon,
        15, false, 1, 5, 1, EquipmentSlot.MainHand, 3, 0, 0, 0);

    private static readonly ItemDefinition Backpack = new(
        "worn-backpack", "Worn Backpack", "", ItemCategory.Container,
        20, false, 1, 5, 1, EquipmentSlot.Backpack, 0, 0, 0, 20);

    private static Dictionary<string, ItemDefinition> AllDefs()
    {
        return new Dictionary<string, ItemDefinition>
        {
            ["copper-coin"] = Coin,
            ["beetle-shell"] = Shell,
            ["rusty-sword"] = Sword,
            ["worn-backpack"] = Backpack,
        };
    }

    [Fact]
    public void CalculateInventoryWeight_EmptyInventory_IsZero()
    {
        var inv = new Inventory(AllDefs());
        int weight = CarryWeight.CalculateInventoryWeight(inv, AllDefs());

        weight.Should().Be(0);
    }

    [Fact]
    public void CalculateInventoryWeight_EquipmentAndBackpack_Sum()
    {
        var inv = new Inventory(AllDefs());
        inv.EquipBackpack(new ItemStack("worn-backpack", 1));
        inv.PickUpItem("rusty-sword", 1);
        inv.EquipItem(0);
        inv.PickUpItem("copper-coin", 5);

        int weight = CarryWeight.CalculateInventoryWeight(inv, AllDefs());

        weight.Should().Be(20 + 15 + 5);
    }

    [Fact]
    public void AdditionalWeightFor_StackableItem_Multiplies()
    {
        int weight = CarryWeight.AdditionalWeightFor(AllDefs(), "copper-coin", 50);
        weight.Should().Be(50);
    }

    [Fact]
    public void AdditionalWeightFor_UnknownItem_IsZero()
    {
        int weight = CarryWeight.AdditionalWeightFor(AllDefs(), "does-not-exist", 1);
        weight.Should().Be(0);
    }

    [Fact]
    public void AdditionalWeightFor_NonPositiveQuantity_IsZero()
    {
        int weight = CarryWeight.AdditionalWeightFor(AllDefs(), "copper-coin", 0);
        weight.Should().Be(0);
    }

    [Fact]
    public void MaxCarryWeightFor_Level1_IsBase()
    {
        ExperienceTable.MaxCarryWeightFor(1).Should().Be(ExperienceTable.BaseCarryWeight);
    }

    [Fact]
    public void MaxCarryWeightFor_Level8_IsBasePlusSevenIncrements()
    {
        int expected = ExperienceTable.BaseCarryWeight + 7 * ExperienceTable.CarryWeightPerLevel;
        ExperienceTable.MaxCarryWeightFor(8).Should().Be(expected);
    }
}
