using FluentAssertions;
using ProjectRook.Game;
using ProjectRook.Game.Npcs;
using Xunit;

namespace ProjectRook.UnitTests;

public class ShopServiceTests
{
    private static readonly ItemDefinition Coin = new(
        "copper-coin", "Copper Coin", "", ItemCategory.Coin,
        1, true, 100, 1, 1, null, 0, 0, 0, 0);

    private static readonly ItemDefinition Sword = new(
        "rusty-sword", "Rusty Sword", "", ItemCategory.Weapon,
        15, false, 1, 5, 1, EquipmentSlot.MainHand, 3, 0, 0, 0);

    private static readonly ItemDefinition Flask = new(
        "small-health-flask", "Small Health Flask", "", ItemCategory.Consumable,
        5, true, 10, 10, 2, null, 0, 0, 0, 0);

    private static readonly ItemDefinition Shell = new(
        "beetle-shell", "Beetle Shell", "", ItemCategory.QuestItem,
        2, true, 100, 0, 0, null, 0, 0, 0, 0);

    private static readonly ItemDefinition Backpack = new(
        "worn-backpack", "Worn Backpack", "", ItemCategory.Container,
        20, false, 1, 5, 1, EquipmentSlot.Backpack, 0, 0, 0, 20);

    private static readonly ItemDefinition Coin100 = new(
        "copper-coin", "Copper Coin", "", ItemCategory.Coin,
        1, true, 100, 1, 1, null, 0, 0, 0, 0);

    private static readonly ItemDefinition SilverCoin = new(
        "silver-coin", "Silver Coin", "", ItemCategory.Coin,
        1, true, 100, 100, 100, null, 0, 0, 0, 0);

    private static readonly ItemDefinition GoldCoin = new(
        "gold-coin", "Gold Coin", "", ItemCategory.Coin,
        1, true, 100, 10000, 10000, null, 0, 0, 0, 0);

    private static Dictionary<string, ItemDefinition> BuildItemDefinitions()
    {
        return new()
        {
            ["copper-coin"] = Coin100,
            ["silver-coin"] = SilverCoin,
            ["gold-coin"] = GoldCoin,
            ["rusty-sword"] = Sword,
            ["small-health-flask"] = Flask,
            ["beetle-shell"] = Shell,
            ["worn-backpack"] = Backpack,
        };
    }

    private static ShopService CreateService(out Dictionary<string, ItemDefinition> items, out Inventory inventory)
    {
        items = BuildItemDefinitions();
        var shops = new Dictionary<string, ShopDefinition>
        {
            ["merchant-shop"] = new ShopDefinition("merchant-shop", new List<string> { "rusty-sword", "small-health-flask" }),
        };
        inventory = new Inventory(items);
        inventory.EquipBackpack(new ItemStack("worn-backpack", 1));
        return new ShopService(shops, items);
    }

    [Fact]
    public void GetCatalog_returns_shop_items()
    {
        var service = CreateService(out _, out _);
        IReadOnlyList<ShopItemInfo> catalog = service.GetCatalog("merchant-shop");

        catalog.Should().HaveCount(2);
        catalog.Should().Contain(c => c.ItemId == "rusty-sword" && c.BuyPrice == 5);
        catalog.Should().Contain(c => c.ItemId == "small-health-flask" && c.BuyPrice == 10);
    }

    [Fact]
    public void GetCatalog_unknown_shop_returns_empty()
    {
        var service = CreateService(out _, out _);
        service.GetCatalog("unknown").Should().BeEmpty();
    }

    [Fact]
    public void Buy_with_enough_money_succeeds()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 10);

        ShopResult result = service.Buy("merchant-shop", "rusty-sword", 1, inv);

        result.Success.Should().BeTrue();
        result.PriceCharged.Should().Be(5);
        inv.CountItemQuantity("copper-coin").Should().Be(5);
        inv.CountItemQuantity("rusty-sword").Should().Be(1);
    }

    [Fact]
    public void Buy_stackable_multiple_quantity()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 30);

        ShopResult result = service.Buy("merchant-shop", "small-health-flask", 3, inv);

        result.Success.Should().BeTrue();
        result.PriceCharged.Should().Be(30);
        inv.CountItemQuantity("copper-coin").Should().Be(0);
        inv.CountItemQuantity("small-health-flask").Should().Be(3);
    }

    [Fact]
    public void Buy_insufficient_funds_fails()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 3);

        ShopResult result = service.Buy("merchant-shop", "rusty-sword", 1, inv);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(ShopError.InsufficientFunds);
        inv.CountItemQuantity("copper-coin").Should().Be(3);
        inv.CountItemQuantity("rusty-sword").Should().Be(0);
    }

    [Fact]
    public void Buy_item_not_in_catalog_fails()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 10);

        ShopResult result = service.Buy("merchant-shop", "worn-backpack", 1, inv);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(ShopError.ItemNotInCatalog);
    }

    [Fact]
    public void Buy_unknown_shop_fails()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 10);

        ShopResult result = service.Buy("unknown-shop", "rusty-sword", 1, inv);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(ShopError.UnknownShop);
    }

    [Fact]
    public void Buy_zero_or_negative_quantity_fails()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 10);

        service.Buy("merchant-shop", "rusty-sword", 0, inv).Success.Should().BeFalse();
        service.Buy("merchant-shop", "rusty-sword", -1, inv).Success.Should().BeFalse();
    }

    [Fact]
    public void Sell_regular_item_pays_money()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("rusty-sword", 1);

        ShopResult result = service.Sell("rusty-sword", 1, inv);

        result.Success.Should().BeTrue();
        result.PricePaid.Should().Be(1);
        inv.CountItemQuantity("rusty-sword").Should().Be(0);
        inv.CountItemQuantity("copper-coin").Should().Be(1);
    }

    [Fact]
    public void Sell_stackable_multiple_quantity()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("small-health-flask", 5);

        ShopResult result = service.Sell("small-health-flask", 3, inv);

        result.Success.Should().BeTrue();
        result.PricePaid.Should().Be(6);
        inv.CountItemQuantity("small-health-flask").Should().Be(2);
        inv.CountItemQuantity("copper-coin").Should().Be(6);
    }

    [Fact]
    public void Sell_quest_item_fails()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("beetle-shell", 5);

        ShopResult result = service.Sell("beetle-shell", 1, inv);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(ShopError.ItemNotForSale);
        inv.CountItemQuantity("beetle-shell").Should().Be(5);
    }

    [Fact]
    public void Sell_copper_coins_fails()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 10);

        ShopResult result = service.Sell("copper-coin", 1, inv);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(ShopError.ItemNotForSale);
    }

    [Fact]
    public void Sell_insufficient_quantity_fails()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("rusty-sword", 1);

        ShopResult result = service.Sell("rusty-sword", 5, inv);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(ShopError.InsufficientQuantity);
        inv.CountItemQuantity("rusty-sword").Should().Be(1);
    }

    [Fact]
    public void Heal_with_money_restores_full_health()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 1000);

        ShopResult result = service.Heal(inv, health: 30, maxHealth: 100, out int newHealth, out int cost);

        result.Success.Should().BeTrue();
        newHealth.Should().Be(100);
        cost.Should().Be(500);
        inv.CountItemQuantity("copper-coin").Should().Be(500);
    }

    [Fact]
    public void Heal_already_full_health_fails()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 10);

        ShopResult result = service.Heal(inv, health: 100, maxHealth: 100, out _, out _);

        result.Success.Should().BeFalse();
        inv.CountItemQuantity("copper-coin").Should().Be(10);
    }

    [Fact]
    public void Heal_insufficient_money_fails()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 3);

        ShopResult result = service.Heal(inv, health: 30, maxHealth: 100, out int newHealth, out _);

        result.Success.Should().BeFalse();
        result.Error.Should().Be(ShopError.InsufficientFunds);
        newHealth.Should().Be(30);
        inv.CountItemQuantity("copper-coin").Should().Be(3);
    }

    [Fact]
    public void Buy_then_sell_preserves_inventory_consistency()
    {
        var service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 10);

        service.Buy("merchant-shop", "rusty-sword", 1, inv).Success.Should().BeTrue();
        inv.CountItemQuantity("copper-coin").Should().Be(5);
        inv.CountItemQuantity("rusty-sword").Should().Be(1);

        ShopResult sell = service.Sell("rusty-sword", 1, inv);
        sell.Success.Should().BeTrue();
        inv.CountItemQuantity("copper-coin").Should().Be(6);
        inv.CountItemQuantity("rusty-sword").Should().Be(0);
    }

    [Fact]
    public void Buy_does_not_break_a_larger_coin_when_smaller_suffices()
    {
        ShopService service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 50);
        inv.PickUpItem("silver-coin", 1);

        ShopResult result = service.Buy("merchant-shop", "rusty-sword", 1, inv);

        result.Success.Should().BeTrue();
        inv.CountItemQuantity("silver-coin").Should().Be(1, "1 silver untouched (5 copper paid in smaller coins)");
        inv.CountItemQuantity("copper-coin").Should().Be(45, "50 - 5 = 45");
        inv.CountItemQuantity("rusty-sword").Should().Be(1);
    }

    [Fact]
    public void Buy_charges_across_multiple_denominations()
    {
        ShopService service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 200);
        inv.PickUpItem("gold-coin", 1);

        // 1 gold = 10000 copper. Buy 3 swords = 15 copper. Should take 15 copper, leave 1 gold.
        ShopResult result = service.Buy("merchant-shop", "rusty-sword", 3, inv);

        result.Success.Should().BeTrue();
        inv.CountItemQuantity("gold-coin").Should().Be(1, "1 gold untouched");
        inv.CountItemQuantity("copper-coin").Should().Be(185, "200 - 15 = 185");
    }

    [Fact]
    public void Buy_fails_when_total_below_balance()
    {
        ShopService service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("copper-coin", 4);

        ShopResult result = service.Buy("merchant-shop", "rusty-sword", 1, inv);

        result.Success.Should().BeFalse();
        inv.CountItemQuantity("copper-coin").Should().Be(4, "no refund because no payment was taken");
    }

    [Fact]
    public void Sell_pays_in_lowest_denomination_possible()
    {
        ShopService service = CreateService(out _, out Inventory inv);
        inv.PickUpItem("rusty-sword", 1);

        // Sell for 1 copper
        ShopResult result = service.Sell("rusty-sword", 1, inv);

        result.Success.Should().BeTrue();
        inv.CountItemQuantity("copper-coin").Should().Be(1);
        inv.CountItemQuantity("silver-coin").Should().Be(0);
        inv.CountItemQuantity("gold-coin").Should().Be(0);
    }
}
