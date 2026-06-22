using FluentAssertions;
using ProjectRook.Domain;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class InterestAreaTests
{
    [Fact]
    public void Positions_within_radius_are_in_range()
    {
        var a = new Position(5, 5);
        var b = new Position(7, 8);

        InterestArea.IsInRange(a, b, 5).Should().BeTrue();
    }

    [Fact]
    public void Positions_at_exact_radius_boundary_are_in_range()
    {
        var a = new Position(5, 5);
        var b = new Position(10, 10);

        InterestArea.IsInRange(a, b, 5).Should().BeTrue();
    }

    [Fact]
    public void Positions_outside_radius_are_not_in_range()
    {
        var a = new Position(5, 5);
        var b = new Position(20, 20);

        InterestArea.IsInRange(a, b, 5).Should().BeFalse();
    }

    [Fact]
    public void Same_position_is_always_in_range()
    {
        var a = new Position(5, 5);

        InterestArea.IsInRange(a, a, 0).Should().BeTrue();
    }

    [Fact]
    public void Radius_zero_excludes_adjacent_tiles()
    {
        var a = new Position(5, 5);
        var b = new Position(6, 5);

        InterestArea.IsInRange(a, b, 0).Should().BeFalse();
    }

    [Fact]
    public void Negative_radius_throws()
    {
        var a = new Position(5, 5);
        var b = new Position(6, 5);

        var act = () => InterestArea.IsInRange(a, b, -1);
        act.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void FilterInRange_returns_only_nearby_items()
    {
        var source = new Position(5, 5);
        var items = new[]
        {
            (Id: "near", Pos: new Position(6, 6)),
            (Id: "far", Pos: new Position(20, 20)),
            (Id: "edge", Pos: new Position(10, 10)),
            (Id: "out", Pos: new Position(11, 11)),
        };

        IReadOnlyList<(string Id, Position Pos)> result =
            InterestArea.FilterInRange(source, 5, items, item => item.Pos);

        result.Should().HaveCount(2);
        result.Select(i => i.Id).Should().BeEquivalentTo(new[] { "near", "edge" });
    }

    [Fact]
    public void FilterInRange_with_empty_list_returns_empty()
    {
        var source = new Position(5, 5);

        IReadOnlyList<(string Id, Position Pos)> result =
            InterestArea.FilterInRange(source, 5, Array.Empty<(string, Position)>(), item => item.Item2);

        result.Should().BeEmpty();
    }
}
