using FluentAssertions;
using ProjectRook.Domain;
using ProjectRook.Game;
using Xunit;

namespace ProjectRook.UnitTests;

public class CorpseManagerTests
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
        return new()
        {
            ["copper-coin"] = Coin,
            ["beetle-shell"] = Shell,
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

    private static CorpseManager CreateManager()
    {
        return new CorpseManager(new FakeClock(), AllDefs());
    }

    [Fact]
    public void CreateCorpse_WithLoot_CreatesCorpseWithItems()
    {
        var manager = CreateManager();
        var loot = new List<LootItem>
        {
            new("beetle-shell", 2),
            new("copper-coin", 5),
        };

        Corpse corpse = manager.CreateCorpse(new Position(5, 5), loot, "player-1", "Cave Beetle");

        corpse.Should().NotBeNull();
        corpse.Position.Should().Be(new Position(5, 5));
        corpse.OwnerPlayerId.Should().Be("player-1");
        corpse.CreatureName.Should().Be("Cave Beetle");
        corpse.IsEmpty.Should().BeFalse();
    }

    [Fact]
    public void CreateCorpse_WithEmptyLoot_CreatesEmptyCorpse()
    {
        var manager = CreateManager();
        var loot = new List<LootItem>();

        Corpse corpse = manager.CreateCorpse(new Position(5, 5), loot, "player-1", "Cave Beetle");

        corpse.IsEmpty.Should().BeTrue();
    }

    [Fact]
    public void GetCorpse_ExistingId_ReturnsCorpse()
    {
        var manager = CreateManager();
        Corpse created = manager.CreateCorpse(new Position(5, 5),
            new List<LootItem> { new("copper-coin", 5) }, "player-1", "Cave Beetle");

        Corpse? found = manager.GetCorpse(created.Id);

        found.Should().NotBeNull();
        found!.Id.Should().Be(created.Id);
    }

    [Fact]
    public void GetCorpse_NonexistentId_ReturnsNull()
    {
        var manager = CreateManager();

        Corpse? found = manager.GetCorpse("nonexistent");

        found.Should().BeNull();
    }

    [Fact]
    public void GetCorpsesInRange_ReturnsOnlyNearbyCorpses()
    {
        var manager = CreateManager();
        manager.CreateCorpse(new Position(5, 5),
            new List<LootItem> { new("copper-coin", 5) }, null, "Cave Beetle");
        manager.CreateCorpse(new Position(50, 50),
            new List<LootItem> { new("copper-coin", 5) }, null, "Cave Beetle");

        var nearby = manager.GetCorpsesInRange(new Position(5, 5), 10);

        nearby.Should().HaveCount(1);
    }

    [Fact]
    public void GetCorpsesInRange_ExcludesEmptyCorpses()
    {
        var manager = CreateManager();
        manager.CreateCorpse(new Position(5, 5),
            new List<LootItem>(), null, "Cave Beetle");

        var nearby = manager.GetCorpsesInRange(new Position(5, 5), 10);

        nearby.Should().BeEmpty();
    }

    [Fact]
    public void TryPickUpItem_ValidPickup_TransfersItem()
    {
        var manager = CreateManager();
        var loot = new List<LootItem> { new("copper-coin", 50) };
        Corpse corpse = manager.CreateCorpse(new Position(5, 5), loot, "player-1", "Cave Beetle");
        var inv = CreateInventoryWithBackpack();

        var result = manager.TryPickUpItem(corpse.Id, 0, inv);

        result.IsSuccess.Should().BeTrue();
        result.ItemId.Should().Be("copper-coin");
        result.Quantity.Should().Be(50);
        inv.Backpack.GetSlot(0)!.ItemId.Should().Be("copper-coin");
        inv.Backpack.GetSlot(0)!.Quantity.Should().Be(50);
    }

    [Fact]
    public void TryPickUpItem_AlreadyPickedUp_ReturnsFail()
    {
        var manager = CreateManager();
        var loot = new List<LootItem>
        {
            new("copper-coin", 50),
            new("beetle-shell", 2),
        };
        Corpse corpse = manager.CreateCorpse(new Position(5, 5), loot, "player-1", "Cave Beetle");
        var inv1 = CreateInventoryWithBackpack();
        var inv2 = CreateInventoryWithBackpack();

        var result1 = manager.TryPickUpItem(corpse.Id, 0, inv1);
        var result2 = manager.TryPickUpItem(corpse.Id, 0, inv2);

        result1.IsSuccess.Should().BeTrue();
        result2.IsSuccess.Should().BeFalse();
        result2.Reason.Should().Be("Slot is empty.");
    }

    [Fact]
    public void TryPickUpItem_LastItemRemovesCorpse()
    {
        var manager = CreateManager();
        var loot = new List<LootItem> { new("copper-coin", 10) };
        Corpse corpse = manager.CreateCorpse(new Position(5, 5), loot, "player-1", "Cave Beetle");
        var inv = CreateInventoryWithBackpack();

        var result = manager.TryPickUpItem(corpse.Id, 0, inv);

        result.IsSuccess.Should().BeTrue();
        result.CorpseEmptied.Should().BeTrue();
        manager.GetCorpse(corpse.Id).Should().BeNull();
    }

    [Fact]
    public void TryPickUpItem_NonexistentCorpse_ReturnsFail()
    {
        var manager = CreateManager();
        var inv = CreateInventoryWithBackpack();

        var result = manager.TryPickUpItem("nonexistent", 0, inv);

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Be("Corpse does not exist.");
    }

    [Fact]
    public void TryPickUpItem_EmptySlot_ReturnsFail()
    {
        var manager = CreateManager();
        Corpse corpse = manager.CreateCorpse(new Position(5, 5),
            new List<LootItem> { new("copper-coin", 10) }, "player-1", "Cave Beetle");
        var inv = CreateInventoryWithBackpack();

        var result = manager.TryPickUpItem(corpse.Id, 5, inv);

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Be("Slot is empty.");
    }

    [Fact]
    public void TryPickUpItem_BackpackFull_ReturnsFail()
    {
        var manager = CreateManager();
        Corpse corpse = manager.CreateCorpse(new Position(5, 5),
            new List<LootItem> { new("rusty-sword", 1) }, "player-1", "Cave Beetle");
        var inv = CreateInventoryWithBackpack();

        for (int i = 0; i < 20; i++)
        {
            inv.PickUpItem("rusty-sword", 1);
        }

        var result = manager.TryPickUpItem(corpse.Id, 0, inv);

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Contain("full");
    }

    [Fact]
    public async Task TryPickUpItem_ConcurrentPickup_DoesNotDuplicate()
    {
        var manager = CreateManager();
        var loot = new List<LootItem> { new("copper-coin", 10) };
        Corpse corpse = manager.CreateCorpse(new Position(5, 5), loot, "player-1", "Cave Beetle");

        var inv1 = CreateInventoryWithBackpack();
        var inv2 = CreateInventoryWithBackpack();

        var task1 = Task.Run(() => manager.TryPickUpItem(corpse.Id, 0, inv1));
        var task2 = Task.Run(() => manager.TryPickUpItem(corpse.Id, 0, inv2));

        CorpsePickupResult[] results = await Task.WhenAll(task1, task2);

        var successCount = results.Count(r => r.IsSuccess);
        successCount.Should().Be(1);

        var totalCoins = results.Where(r => r.IsSuccess).Sum(r => r.Quantity);
        totalCoins.Should().Be(10);

        var inv1Coins = inv1.Backpack.GetAllItems().Where(i => i.itemId == "copper-coin").Sum(i => i.quantity);
        var inv2Coins = inv2.Backpack.GetAllItems().Where(i => i.itemId == "copper-coin").Sum(i => i.quantity);
        (inv1Coins + inv2Coins).Should().Be(10);
    }

    [Fact]
    public void RemoveEmptyCorpses_RemovesOnlyEmpty()
    {
        var manager = CreateManager();
        Corpse corpse1 = manager.CreateCorpse(new Position(5, 5),
            new List<LootItem> { new("copper-coin", 10) }, null, "Cave Beetle");
        manager.CreateCorpse(new Position(6, 6),
            new List<LootItem>(), null, "Cave Beetle");

        manager.RemoveEmptyCorpses();

        manager.GetCorpse(corpse1.Id).Should().NotBeNull();
        manager.GetAllCorpses().Should().HaveCount(1);
    }
}
