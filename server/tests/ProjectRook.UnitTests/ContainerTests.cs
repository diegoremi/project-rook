using FluentAssertions;
using ProjectRook.Game;
using Xunit;

namespace ProjectRook.UnitTests;

public class ContainerTests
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
        return new() { ["copper-coin"] = Coin, ["beetle-shell"] = Shell, ["rusty-sword"] = Sword, ["worn-backpack"] = Backpack };
    }

    [Fact]
    public void AddItem_Stackable_MergesIntoExistingStack()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 50, defs);
        container.AddItem("copper-coin", 30, defs);

        var stack = container.GetSlot(0);
        stack.Should().NotBeNull();
        stack!.ItemId.Should().Be("copper-coin");
        stack.Quantity.Should().Be(80);
    }

    [Fact]
    public void AddItem_Stackable_OverflowGoesToNewSlot()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 100, defs);
        container.AddItem("copper-coin", 50, defs);

        var slot0 = container.GetSlot(0);
        var slot1 = container.GetSlot(1);
        slot0!.Quantity.Should().Be(100);
        slot1!.ItemId.Should().Be("copper-coin");
        slot1.Quantity.Should().Be(50);
    }

    [Fact]
    public void AddItem_NonStackable_GoesToSeparateSlots()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("rusty-sword", 3, defs);

        container.GetSlot(0)!.ItemId.Should().Be("rusty-sword");
        container.GetSlot(0)!.Quantity.Should().Be(1);
        container.GetSlot(1)!.ItemId.Should().Be("rusty-sword");
        container.GetSlot(1)!.Quantity.Should().Be(1);
        container.GetSlot(2)!.ItemId.Should().Be("rusty-sword");
        container.GetSlot(2)!.Quantity.Should().Be(1);
        container.GetSlot(3).Should().BeNull();
    }

    [Fact]
    public void AddItem_FullContainer_ReturnsFail()
    {
        var container = new Container(1);
        var defs = AllDefs();

        container.AddItem("rusty-sword", 1, defs);
        var result = container.AddItem("rusty-sword", 1, defs);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(InventoryError.ContainerFull);
    }

    [Fact]
    public void AddItem_ContainerCycle_ReturnsFail()
    {
        var container = new Container(5, "worn-backpack");
        var defs = AllDefs();

        var result = container.AddItem("worn-backpack", 1, defs);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(InventoryError.ContainerCycle);
    }

    [Fact]
    public void MoveItem_ToEmptySlot_MovesItem()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 10, defs);
        var result = container.MoveItem(0, 2, defs);

        result.Success.Should().BeTrue();
        container.GetSlot(0).Should().BeNull();
        container.GetSlot(2)!.ItemId.Should().Be("copper-coin");
        container.GetSlot(2)!.Quantity.Should().Be(10);
    }

    [Fact]
    public void MoveItem_SameItemId_MergesStacks()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 50, defs);
        container.SplitStack(0, 20, 1, defs);
        var result = container.MoveItem(1, 0, defs);

        result.Success.Should().BeTrue();
        container.GetSlot(0)!.Quantity.Should().Be(50);
        container.GetSlot(1).Should().BeNull();
    }

    [Fact]
    public void MoveItem_DifferentItems_SwapsSlots()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 10, defs);
        container.AddItem("beetle-shell", 5, defs);
        var result = container.MoveItem(0, 1, defs);

        result.Success.Should().BeTrue();
        container.GetSlot(0)!.ItemId.Should().Be("beetle-shell");
        container.GetSlot(1)!.ItemId.Should().Be("copper-coin");
    }

    [Fact]
    public void SplitStack_ValidSplit_CreatesNewStack()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 50, defs);
        var result = container.SplitStack(0, 20, 1, defs);

        result.Success.Should().BeTrue();
        container.GetSlot(0)!.Quantity.Should().Be(30);
        container.GetSlot(1)!.Quantity.Should().Be(20);
        container.GetSlot(1)!.ItemId.Should().Be("copper-coin");
    }

    [Fact]
    public void SplitStack_EntireStack_ReturnsFail()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 50, defs);
        var result = container.SplitStack(0, 50, 1, defs);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(InventoryError.InsufficientQuantity);
    }

    [Fact]
    public void SplitStack_OccupiedTarget_ReturnsFail()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 50, defs);
        container.AddItem("beetle-shell", 5, defs);
        var result = container.SplitStack(0, 20, 1, defs);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(InventoryError.SlotOccupied);
    }

    [Fact]
    public void SplitStack_SameSlot_ReturnsFail()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 50, defs);
        var result = container.SplitStack(0, 20, 0, defs);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(InventoryError.SameSlot);
    }

    [Fact]
    public void RemoveFromSlot_PartialRemoval_KeepsRemaining()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 50, defs);
        var removed = container.RemoveFromSlot(0, 20);

        removed!.ItemId.Should().Be("copper-coin");
        removed.Quantity.Should().Be(20);
        container.GetSlot(0)!.Quantity.Should().Be(30);
    }

    [Fact]
    public void RemoveFromSlot_FullRemoval_ClearsSlot()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 50, defs);
        var removed = container.RemoveFromSlot(0, 50);

        removed!.Quantity.Should().Be(50);
        container.GetSlot(0).Should().BeNull();
    }

    [Fact]
    public void IsEmpty_WithItems_ReturnsFalse()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 10, defs);

        container.IsEmpty.Should().BeFalse();
    }

    [Fact]
    public void IsEmpty_AfterRemovingAll_ReturnsTrue()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 10, defs);
        container.RemoveFromSlot(0, 10);

        container.IsEmpty.Should().BeTrue();
    }

    [Fact]
    public void UsedSlotCount_ReturnsCorrectCount()
    {
        var container = new Container(5);
        var defs = AllDefs();

        container.AddItem("copper-coin", 10, defs);
        container.AddItem("beetle-shell", 5, defs);

        container.UsedSlotCount.Should().Be(2);
    }
}
