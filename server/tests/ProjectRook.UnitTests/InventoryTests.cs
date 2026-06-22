using FluentAssertions;
using ProjectRook.Game;
using Xunit;

namespace ProjectRook.UnitTests;

public class InventoryTests
{
    private static readonly ItemDefinition Sword = new(
        "rusty-sword", "Rusty Sword", "", ItemCategory.Weapon,
        15, false, 1, 5, 1, EquipmentSlot.MainHand, 3, 0, 0, 0);

    private static readonly ItemDefinition Shield = new(
        "wooden-shield", "Wooden Shield", "", ItemCategory.Shield,
        10, false, 1, 5, 1, EquipmentSlot.OffHand, 0, 2, 0, 0);

    private static readonly ItemDefinition Tunic = new(
        "cloth-tunic", "Cloth Tunic", "", ItemCategory.Armor,
        8, false, 1, 3, 1, EquipmentSlot.Armor, 0, 0, 1, 0);

    private static readonly ItemDefinition Coin = new(
        "copper-coin", "Copper Coin", "", ItemCategory.Coin,
        1, true, 100, 1, 1, null, 0, 0, 0, 0);

    private static readonly ItemDefinition Backpack = new(
        "worn-backpack", "Worn Backpack", "", ItemCategory.Container,
        20, false, 1, 5, 1, EquipmentSlot.Backpack, 0, 0, 0, 20);

    private static readonly ItemDefinition Shell = new(
        "beetle-shell", "Beetle Shell", "", ItemCategory.QuestItem,
        2, true, 100, 0, 0, null, 0, 0, 0, 0);

    private static Dictionary<string, ItemDefinition> AllDefs()
    {
        return new()
        {
            ["rusty-sword"] = Sword,
            ["wooden-shield"] = Shield,
            ["cloth-tunic"] = Tunic,
            ["copper-coin"] = Coin,
            ["worn-backpack"] = Backpack,
            ["beetle-shell"] = Shell,
        };
    }

    private static Inventory CreateInventoryWithBackpack()
    {
        var inv = new Inventory(AllDefs());
        inv.EquipBackpack(new ItemStack("worn-backpack", 1));
        return inv;
    }

    [Fact]
    public void NewInventory_HasNoEquipmentBonus()
    {
        var inv = new Inventory(AllDefs());

        inv.GetAttackBonus().Should().Be(0);
        inv.GetDefenseBonus().Should().Be(0);
        inv.GetArmorBonus().Should().Be(0);
    }

    [Fact]
    public void EquipItem_Weapon_AddsAttackBonus()
    {
        var inv = CreateInventoryWithBackpack();
        inv.Backpack.AddItem("rusty-sword", 1, AllDefs());

        var result = inv.EquipItem(0);

        result.Success.Should().BeTrue();
        inv.GetAttackBonus().Should().Be(3);
        inv.GetEquipment(EquipmentSlot.MainHand)!.ItemId.Should().Be("rusty-sword");
    }

    [Fact]
    public void EquipItem_Shield_AddsDefenseBonus()
    {
        var inv = CreateInventoryWithBackpack();
        inv.Backpack.AddItem("wooden-shield", 1, AllDefs());

        var result = inv.EquipItem(0);

        result.Success.Should().BeTrue();
        inv.GetDefenseBonus().Should().Be(2);
        inv.GetEquipment(EquipmentSlot.OffHand)!.ItemId.Should().Be("wooden-shield");
    }

    [Fact]
    public void EquipItem_Armor_AddsArmorBonus()
    {
        var inv = CreateInventoryWithBackpack();
        inv.Backpack.AddItem("cloth-tunic", 1, AllDefs());

        var result = inv.EquipItem(0);

        result.Success.Should().BeTrue();
        inv.GetArmorBonus().Should().Be(1);
    }

    [Fact]
    public void EquipItem_SwapsWithCurrentEquipment()
    {
        var inv = CreateInventoryWithBackpack();
        var defs = AllDefs();
        inv.Backpack.AddItem("rusty-sword", 1, defs);
        inv.EquipItem(0);
        inv.Backpack.AddItem("wooden-shield", 1, defs);

        inv.GetAttackBonus().Should().Be(3);

        inv.Backpack.AddItem("rusty-sword", 1, defs);
        var slot = FindSlotWithItem(inv, "rusty-sword");
        var result = inv.EquipItem(slot);

        result.Success.Should().BeTrue();
        inv.GetEquipment(EquipmentSlot.MainHand)!.ItemId.Should().Be("rusty-sword");
    }

    [Fact]
    public void UnequipItem_ReturnsItemToBackpack()
    {
        var inv = CreateInventoryWithBackpack();
        var defs = AllDefs();
        inv.Backpack.AddItem("rusty-sword", 1, defs);
        inv.EquipItem(0);

        var result = inv.UnequipItem(EquipmentSlot.MainHand);

        result.Success.Should().BeTrue();
        inv.GetEquipment(EquipmentSlot.MainHand).Should().BeNull();
        inv.GetAttackBonus().Should().Be(0);
        FindSlotWithItem(inv, "rusty-sword").Should().BeGreaterThanOrEqualTo(0);
    }

    [Fact]
    public void UnequipItem_EmptySlot_ReturnsFail()
    {
        var inv = CreateInventoryWithBackpack();

        var result = inv.UnequipItem(EquipmentSlot.MainHand);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(InventoryError.ItemNotFound);
    }

    [Fact]
    public void EquipItem_NonEquippableItem_ReturnsFail()
    {
        var inv = CreateInventoryWithBackpack();
        inv.Backpack.AddItem("copper-coin", 10, AllDefs());

        var result = inv.EquipItem(0);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(InventoryError.InvalidItemForSlot);
    }

    [Fact]
    public void PickUpItem_WithBackpack_AddsItem()
    {
        var inv = CreateInventoryWithBackpack();

        var result = inv.PickUpItem("copper-coin", 50);

        result.Success.Should().BeTrue();
        inv.Backpack.GetSlot(0)!.ItemId.Should().Be("copper-coin");
        inv.Backpack.GetSlot(0)!.Quantity.Should().Be(50);
    }

    [Fact]
    public void PickUpItem_NoBackpack_ReturnsFail()
    {
        var inv = new Inventory(AllDefs());

        var result = inv.PickUpItem("copper-coin", 50);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(InventoryError.NoBackpackEquipped);
    }

    [Fact]
    public void PickUpItem_Stackable_MergesWithExisting()
    {
        var inv = CreateInventoryWithBackpack();
        var defs = AllDefs();

        inv.PickUpItem("copper-coin", 50);
        inv.PickUpItem("copper-coin", 30);

        inv.Backpack.GetSlot(0)!.Quantity.Should().Be(80);
    }

    [Fact]
    public void PickUpItem_FullBackpack_ReturnsFail()
    {
        var inv = CreateInventoryWithBackpack();
        var defs = AllDefs();

        for (int i = 0; i < 20; i++)
        {
            inv.PickUpItem("rusty-sword", 1);
        }

        var result = inv.PickUpItem("rusty-sword", 1);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(InventoryError.ContainerFull);
    }

    [Fact]
    public void SplitStackInBackpack_ValidSplit_CreatesNewStack()
    {
        var inv = CreateInventoryWithBackpack();
        inv.PickUpItem("copper-coin", 50);

        var result = inv.SplitStackInBackpack(0, 20, 1);

        result.Success.Should().BeTrue();
        inv.Backpack.GetSlot(0)!.Quantity.Should().Be(30);
        inv.Backpack.GetSlot(1)!.Quantity.Should().Be(20);
    }

    [Fact]
    public void MoveItemInBackpack_MergesStacks()
    {
        var inv = CreateInventoryWithBackpack();
        inv.PickUpItem("copper-coin", 50);
        inv.SplitStackInBackpack(0, 20, 1);

        var result = inv.MoveItemInBackpack(1, 0);

        result.Success.Should().BeTrue();
        inv.Backpack.GetSlot(0)!.Quantity.Should().Be(50);
        inv.Backpack.GetSlot(1).Should().BeNull();
    }

    [Fact]
    public void EquipBackpack_SetsBackpackCapacity()
    {
        var inv = new Inventory(AllDefs());

        inv.Backpack.Capacity.Should().Be(0);

        inv.EquipBackpack(new ItemStack("worn-backpack", 1));

        inv.Backpack.Capacity.Should().Be(20);
        inv.GetEquipment(EquipmentSlot.Backpack)!.ItemId.Should().Be("worn-backpack");
    }

    [Fact]
    public void UnequipBackpack_WithItems_ReturnsFail()
    {
        var inv = CreateInventoryWithBackpack();
        inv.PickUpItem("copper-coin", 10);

        var result = inv.UnequipItem(EquipmentSlot.Backpack);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(InventoryError.InvalidItemForSlot);
    }

    [Fact]
    public void UnequipBackpack_ReturnsFail()
    {
        var inv = CreateInventoryWithBackpack();

        var result = inv.UnequipItem(EquipmentSlot.Backpack);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(InventoryError.InvalidItemForSlot);
    }

    [Fact]
    public void ContainerCycle_PreventsSelfPlacement()
    {
        var inv = CreateInventoryWithBackpack();

        var isCycle = inv.IsContainerCycle("worn-backpack", 0);

        isCycle.Should().BeTrue();
    }

    [Fact]
    public void ContainerCycle_NonContainer_ReturnsFalse()
    {
        var inv = CreateInventoryWithBackpack();

        var isCycle = inv.IsContainerCycle("copper-coin", 0);

        isCycle.Should().BeFalse();
    }

    [Fact]
    public void MultipleEquipment_BonusesStack()
    {
        var inv = CreateInventoryWithBackpack();
        var defs = AllDefs();

        inv.Backpack.AddItem("rusty-sword", 1, defs);
        inv.EquipItem(0);
        inv.Backpack.AddItem("wooden-shield", 1, defs);
        inv.EquipItem(0);
        inv.Backpack.AddItem("cloth-tunic", 1, defs);
        inv.EquipItem(0);

        inv.GetAttackBonus().Should().Be(3);
        inv.GetDefenseBonus().Should().Be(2);
        inv.GetArmorBonus().Should().Be(1);
    }

    private static int FindSlotWithItem(Inventory inv, string itemId)
    {
        var slots = inv.Backpack.GetAllSlots();
        for (int i = 0; i < slots.Count; i++)
        {
            if (slots[i] is not null && slots[i]!.ItemId == itemId)
            {
                return i;
            }
        }
        return -1;
    }

    private static int FindSecondSlotWithItem(Inventory inv, string itemId, int excludeSlot)
    {
        var slots = inv.Backpack.GetAllSlots();
        for (int i = 0; i < slots.Count; i++)
        {
            if (i != excludeSlot && slots[i] is not null && slots[i]!.ItemId == itemId)
            {
                return i;
            }
        }
        return -1;
    }
}
