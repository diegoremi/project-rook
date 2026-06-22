using FluentAssertions;
using ProjectRook.Game;
using ProjectRook.Game.Npcs;
using Xunit;

namespace ProjectRook.UnitTests;

public class InventoryRemoveQuantityTests
{
    private static readonly ItemDefinition Coin = new(
        "copper-coin", "Copper Coin", "", ItemCategory.Coin,
        1, true, 100, 1, 1, null, 0, 0, 0, 0);

    private static readonly ItemDefinition Sword = new(
        "rusty-sword", "Rusty Sword", "", ItemCategory.Weapon,
        15, false, 1, 5, 1, EquipmentSlot.MainHand, 3, 0, 0, 0);

    private static readonly ItemDefinition Backpack = new(
        "worn-backpack", "Worn Backpack", "", ItemCategory.Container,
        20, false, 1, 5, 1, EquipmentSlot.Backpack, 0, 0, 0, 20);

    private static Dictionary<string, ItemDefinition> AllDefs()
    {
        return new()
        {
            ["copper-coin"] = Coin,
            ["rusty-sword"] = Sword,
            ["worn-backpack"] = Backpack,
        };
    }

    private static Inventory CreateInventoryWithBackpack()
    {
        var inv = new Inventory(AllDefs());
        inv.EquipBackpack(new ItemStack("worn-backpack", 1));
        return inv;
    }

    [Fact]
    public void CountQuantity_empty_backpack_returns_zero()
    {
        var inv = CreateInventoryWithBackpack();
        inv.CountItemQuantity("copper-coin").Should().Be(0);
    }

    [Fact]
    public void CountQuantity_sums_across_multiple_stacks()
    {
        var inv = CreateInventoryWithBackpack();
        inv.PickUpItem("copper-coin", 50);
        inv.PickUpItem("copper-coin", 30);

        inv.CountItemQuantity("copper-coin").Should().Be(80);
    }

    [Fact]
    public void RemoveQuantity_removes_from_single_stack()
    {
        var inv = CreateInventoryWithBackpack();
        inv.PickUpItem("copper-coin", 50);

        var result = inv.RemoveItemQuantity("copper-coin", 20);

        result.Success.Should().BeTrue();
        inv.CountItemQuantity("copper-coin").Should().Be(30);
    }

    [Fact]
    public void RemoveQuantity_removes_across_multiple_stacks()
    {
        var inv = CreateInventoryWithBackpack();
        inv.PickUpItem("copper-coin", 50);
        inv.PickUpItem("copper-coin", 30);

        var result = inv.RemoveItemQuantity("copper-coin", 60);

        result.Success.Should().BeTrue();
        inv.CountItemQuantity("copper-coin").Should().Be(20);
    }

    [Fact]
    public void RemoveQuantity_exact_amount_clears_stacks()
    {
        var inv = CreateInventoryWithBackpack();
        inv.PickUpItem("copper-coin", 50);

        var result = inv.RemoveItemQuantity("copper-coin", 50);

        result.Success.Should().BeTrue();
        inv.CountItemQuantity("copper-coin").Should().Be(0);
    }

    [Fact]
    public void RemoveQuantity_more_than_available_fails()
    {
        var inv = CreateInventoryWithBackpack();
        inv.PickUpItem("copper-coin", 5);

        var result = inv.RemoveItemQuantity("copper-coin", 10);

        result.Success.Should().BeFalse();
        inv.CountItemQuantity("copper-coin").Should().Be(5);
    }

    [Fact]
    public void RemoveQuantity_zero_or_negative_fails()
    {
        var inv = CreateInventoryWithBackpack();
        inv.PickUpItem("copper-coin", 10);

        inv.RemoveItemQuantity("copper-coin", 0).Success.Should().BeFalse();
        inv.RemoveItemQuantity("copper-coin", -5).Success.Should().BeFalse();
        inv.CountItemQuantity("copper-coin").Should().Be(10);
    }

    [Fact]
    public void RemoveQuantity_without_backpack_fails()
    {
        var inv = new Inventory(AllDefs());

        var result = inv.RemoveItemQuantity("copper-coin", 1);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(InventoryError.NoBackpackEquipped);
    }

    [Fact]
    public void CanAddItem_stackable_with_existing_space_returns_true()
    {
        var inv = CreateInventoryWithBackpack();
        inv.PickUpItem("copper-coin", 30);

        inv.CanAddItem("copper-coin", 70).Should().BeTrue();
    }

    [Fact]
    public void CanAddItem_non_stackable_with_enough_slots_returns_true()
    {
        var inv = CreateInventoryWithBackpack();

        inv.CanAddItem("rusty-sword", 5).Should().BeTrue();
    }

    [Fact]
    public void CanAddItem_non_stackable_without_slots_returns_false()
    {
        var inv = CreateInventoryWithBackpack();
        for (int i = 0; i < 20; i++)
        {
            inv.PickUpItem("rusty-sword", 1);
        }

        inv.CanAddItem("rusty-sword", 1).Should().BeFalse();
    }

    [Fact]
    public void CanAddItem_without_backpack_returns_false()
    {
        var inv = new Inventory(AllDefs());
        inv.CanAddItem("copper-coin", 1).Should().BeFalse();
    }
}
