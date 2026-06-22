using FluentAssertions;
using ProjectRook.Game;
using ProjectRook.Game.Banks;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class BankServiceTests
{
    private static readonly Guid CharA = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid CharB = Guid.Parse("22222222-2222-2222-2222-222222222222");

    private static IReadOnlyDictionary<string, ItemDefinition> BuildItems()
    {
        return new Dictionary<string, ItemDefinition>
        {
            ["copper-coin"] = new ItemDefinition("copper-coin", "Copper", "", ItemCategory.Coin, 0, true, 100, 1, 1, null, 0, 0, 0, 0),
            ["silver-coin"] = new ItemDefinition("silver-coin", "Silver", "", ItemCategory.Coin, 0, true, 100, 100, 100, null, 0, 0, 0, 0),
            ["gold-coin"] = new ItemDefinition("gold-coin", "Gold", "", ItemCategory.Coin, 0, true, 100, 10000, 10000, null, 0, 0, 0, 0),
            ["platinum-coin"] = new ItemDefinition("platinum-coin", "Platinum", "", ItemCategory.Coin, 0, true, 100, 1000000, 1000000, null, 0, 0, 0, 0),
        };
    }

    [Fact]
    public void GetOrCreate_creates_empty_bank()
    {
        var service = new BankService(BuildItems());

        Container bank = service.GetOrCreate(CharA);

        bank.IsEmpty.Should().BeTrue();
        bank.Capacity.Should().Be(BankService.DefaultCapacity);
    }

    [Fact]
    public void Deposit_adds_items_to_bank()
    {
        var service = new BankService(BuildItems());

        InventoryResult result = service.Deposit(CharA, "copper-coin", 50);

        result.Success.Should().BeTrue();
        service.Get(CharA)!.CountQuantity("copper-coin").Should().Be(50);
    }

    [Fact]
    public void Deposit_100_copper_auto_promotes_to_1_silver()
    {
        var service = new BankService(BuildItems());

        service.Deposit(CharA, "copper-coin", 100);

        Container bank = service.Get(CharA)!;
        bank.CountQuantity("copper-coin").Should().Be(0);
        bank.CountQuantity("silver-coin").Should().Be(1);
    }

    [Fact]
    public void Deposit_250_copper_promotes_2_silver_and_keeps_50_copper()
    {
        var service = new BankService(BuildItems());

        service.Deposit(CharA, "copper-coin", 250);

        Container bank = service.Get(CharA)!;
        bank.CountQuantity("copper-coin").Should().Be(50);
        bank.CountQuantity("silver-coin").Should().Be(2);
    }

    [Fact]
    public void Deposit_chains_promotions_to_platinum()
    {
        var service = new BankService(BuildItems());

        // 100M copper = 1M silver = 10K gold = 100 platinum
        service.Deposit(CharA, "copper-coin", 100_000_000);

        Container bank = service.Get(CharA)!;
        bank.CountQuantity("platinum-coin").Should().Be(100);
        bank.CountQuantity("gold-coin").Should().Be(0);
        bank.CountQuantity("silver-coin").Should().Be(0);
        bank.CountQuantity("copper-coin").Should().Be(0);
    }

    [Fact]
    public void Withdraw_removes_from_bank()
    {
        var service = new BankService(BuildItems());
        service.Deposit(CharA, "copper-coin", 30);

        InventoryResult result = service.Withdraw(CharA, "copper-coin", 10);

        result.Success.Should().BeTrue();
        service.Get(CharA)!.CountQuantity("copper-coin").Should().Be(20);
    }

    [Fact]
    public void Withdraw_rejects_when_not_enough()
    {
        var service = new BankService(BuildItems());
        service.Deposit(CharA, "copper-coin", 10);

        InventoryResult result = service.Withdraw(CharA, "copper-coin", 50);

        result.Success.Should().BeFalse();
    }

    [Fact]
    public void WithdrawFromSlot_removes_exact_slot()
    {
        var service = new BankService(BuildItems());
        service.Deposit(CharA, "copper-coin", 30);
        Container bank = service.Get(CharA)!;
        int slot = 0;
        for (int i = 0; i < bank.Capacity; i++)
        {
            if (bank.GetSlot(i)?.ItemId == "copper-coin")
            {
                slot = i;
                break;
            }
        }

        InventoryResult result = service.WithdrawFromSlot(CharA, slot, 5);

        result.Success.Should().BeTrue();
        bank.CountQuantity("copper-coin").Should().Be(25);
    }

    [Fact]
    public void Banks_are_per_character_isolated()
    {
        var service = new BankService(BuildItems());
        service.Deposit(CharA, "copper-coin", 100);
        service.Deposit(CharB, "copper-coin", 50);

        service.Get(CharA)!.CountQuantity("silver-coin").Should().Be(1);
        service.Get(CharA)!.CountQuantity("copper-coin").Should().Be(0);
        service.Get(CharB)!.CountQuantity("silver-coin").Should().Be(0);
        service.Get(CharB)!.CountQuantity("copper-coin").Should().Be(50);
    }

    [Fact]
    public void Deposit_rejects_zero_quantity()
    {
        var service = new BankService(BuildItems());
        InventoryResult result = service.Deposit(CharA, "copper-coin", 0);
        result.Success.Should().BeFalse();
    }

    [Fact]
    public void Snapshot_returns_all_banks()
    {
        var service = new BankService(BuildItems());
        service.Deposit(CharA, "copper-coin", 10);
        service.Deposit(CharB, "copper-coin", 20);

        IReadOnlyDictionary<Guid, Container> snapshot = service.Snapshot();

        snapshot.Should().HaveCount(2);
        snapshot[CharA].CountQuantity("copper-coin").Should().Be(10);
        snapshot[CharB].CountQuantity("copper-coin").Should().Be(20);
    }
}
