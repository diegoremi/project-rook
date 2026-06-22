using FluentAssertions;
using ProjectRook.Game.Currency;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class CoinTests
{
    [Fact]
    public void ValueInCopper_returns_correct_multipliers()
    {
        Coin.ValueInCopper(Coin.Copper).Should().Be(1);
        Coin.ValueInCopper(Coin.Silver).Should().Be(100);
        Coin.ValueInCopper(Coin.Gold).Should().Be(10_000);
        Coin.ValueInCopper(Coin.Platinum).Should().Be(1_000_000);
    }

    [Fact]
    public void ValueInCopper_returns_zero_for_unknown()
    {
        Coin.ValueInCopper("beetle-shell").Should().Be(0);
    }

    [Fact]
    public void IsCoin_recognizes_all_four_denominations()
    {
        Coin.IsCoin(Coin.Copper).Should().BeTrue();
        Coin.IsCoin(Coin.Silver).Should().BeTrue();
        Coin.IsCoin(Coin.Gold).Should().BeTrue();
        Coin.IsCoin(Coin.Platinum).Should().BeTrue();
    }

    [Fact]
    public void IsCoin_rejects_non_coins()
    {
        Coin.IsCoin("beetle-shell").Should().BeFalse();
        Coin.IsCoin("worn-backpack").Should().BeFalse();
    }

    [Fact]
    public void Format_handles_zero()
    {
        Coin.Format(0).Should().Be("0c");
    }

    [Fact]
    public void Format_breaks_down_by_denomination()
    {
        // 1p 0g 5s 23c = 1_000_000 + 0 + 500 + 23 = 1_000_523
        Coin.Format(1_000_523).Should().Be("1p 5s 23c");
    }

    [Fact]
    public void Format_shows_only_non_zero_denominations()
    {
        // 50 copper
        Coin.Format(50).Should().Be("50c");
        // 100 copper = 1 silver
        Coin.Format(100).Should().Be("1s");
        // 10000 copper = 1 gold
        Coin.Format(10_000).Should().Be("1g");
    }

    [Fact]
    public void Format_handles_mixed_gold_and_silver()
    {
        // 1g 23s 0c = 10000 + 2300 = 12300
        Coin.Format(12_300).Should().Be("1g 23s");
    }
}
