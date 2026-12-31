using FluentAssertions;
using ProjectRook.Api.GameLoop;
using Xunit;

namespace ProjectRook.UnitTests;

public class VisibilityChangesTests
{
    [Fact]
    public void UnchangedIds_ReusePreviousSetAndDoNotEmitTransitions()
    {
        HashSet<string> previous = ["rat", "beetle"];
        var changes = VisibilityChanges<string>.Compare(previous, ["rat", "beetle"], id => id);

        changes.VisibleIds.Should().BeSameAs(previous);
        changes.Entered.Should().BeEmpty();
        changes.Left.Should().BeEmpty();
    }

    [Fact]
    public void SameCountWithDifferentIds_PreservesOrderAndOriginalSnapshot()
    {
        HashSet<string> previous = ["rat", "snake", "wolf"];
        var changes = VisibilityChanges<string>.Compare(previous, ["bat", "snake", "ant"], id => id);

        changes.Left.Should().Equal("rat", "wolf");
        changes.Entered.Should().Equal("bat", "ant");
        changes.VisibleIds.Should().Equal("bat", "snake", "ant");
        previous.Should().Equal("rat", "snake", "wolf");
    }

    [Fact]
    public void ReorderedIds_OnlyAffectTheOrderOfLaterDepartures()
    {
        HashSet<string> previous = ["rat", "beetle"];
        var reordered = VisibilityChanges<string>.Compare(previous, ["beetle", "rat"], id => id);

        reordered.Left.Should().BeEmpty();
        reordered.Entered.Should().BeEmpty();

        var empty = VisibilityChanges<string>.Compare(reordered.VisibleIds, [], id => id);
        empty.Left.Should().Equal("beetle", "rat");
        empty.VisibleIds.Should().BeEmpty();
    }
}
