using FluentAssertions;
using ProjectRook.Api.Contracts;
using ProjectRook.Domain;
using ProjectRook.Game;
using Xunit;

namespace ProjectRook.UnitTests;

public class CorpseMapperTests
{
    [Fact]
    public void Created_PreservesSlotIndicesAndFallsBackToUnknownItemId()
    {
        var coin = new ItemDefinition("coin", "Copper Coin", "", ItemCategory.Coin,
            1, true, 100, 1, 1, null, 0, 0, 0, 0);
        var definitions = new Dictionary<string, ItemDefinition> { [coin.Id] = coin };
        var items = new Container(4);
        items.SetSlotForRestore(1, new ItemStack(coin.Id, 7));
        items.SetSlotForRestore(3, new ItemStack("unknown", 2));
        var corpse = new Corpse("corpse-1", new Position(4, 5), items, null, DateTimeOffset.UnixEpoch, "Rat");

        var created = CorpseMapper.Created(corpse, definitions);

        created.CorpseId.Should().Be(corpse.Id);
        created.X.Should().Be(4);
        created.Y.Should().Be(5);
        created.CreatureName.Should().Be("Rat");
        created.Items.Should().Equal(
            new CorpseItemInfo("coin", "Copper Coin", 7, 1),
            new CorpseItemInfo("unknown", "unknown", 2, 3));
        items.ClearSlot(1);
        CorpseMapper.Items(corpse, definitions).Should().Equal(new CorpseItemInfo("unknown", "unknown", 2, 3));
    }
}
