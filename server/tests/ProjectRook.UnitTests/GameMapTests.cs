using FluentAssertions;
using ProjectRook.Domain;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class GameMapTests
{
    [Fact]
    public void InBounds_returns_true_for_valid_coordinates()
    {
        var solid = new bool[3, 3];
        var map = new GameMap(3, 3, solid, new Position(0, 0));

        map.InBounds(0, 0).Should().BeTrue();
        map.InBounds(2, 2).Should().BeTrue();
        map.InBounds(1, 1).Should().BeTrue();
    }

    [Fact]
    public void InBounds_returns_false_for_out_of_bounds_coordinates()
    {
        var solid = new bool[3, 3];
        var map = new GameMap(3, 3, solid, new Position(0, 0));

        map.InBounds(-1, 0).Should().BeFalse();
        map.InBounds(0, -1).Should().BeFalse();
        map.InBounds(3, 0).Should().BeFalse();
        map.InBounds(0, 3).Should().BeFalse();
    }

    [Fact]
    public void IsSolid_returns_true_for_solid_tiles()
    {
        var solid = new bool[3, 3];
        solid[1, 1] = true;
        var map = new GameMap(3, 3, solid, new Position(0, 0));

        map.IsSolid(1, 1).Should().BeTrue();
        map.IsSolid(0, 0).Should().BeFalse();
    }

    [Fact]
    public void IsSolid_returns_true_for_out_of_bounds()
    {
        var solid = new bool[3, 3];
        var map = new GameMap(3, 3, solid, new Position(0, 0));

        map.IsSolid(-1, 0).Should().BeTrue();
        map.IsSolid(3, 3).Should().BeTrue();
    }

    [Fact]
    public void IsWalkable_returns_true_for_walkable_tiles()
    {
        var solid = new bool[3, 3];
        var map = new GameMap(3, 3, solid, new Position(0, 0));

        map.IsWalkable(0, 0).Should().BeTrue();
        map.IsWalkable(2, 2).Should().BeTrue();
    }

    [Fact]
    public void IsWalkable_returns_false_for_solid_tiles()
    {
        var solid = new bool[3, 3];
        solid[1, 1] = true;
        var map = new GameMap(3, 3, solid, new Position(0, 0));

        map.IsWalkable(1, 1).Should().BeFalse();
    }

    [Fact]
    public void IsWalkable_returns_false_for_out_of_bounds()
    {
        var solid = new bool[3, 3];
        var map = new GameMap(3, 3, solid, new Position(0, 0));

        map.IsWalkable(-1, 0).Should().BeFalse();
        map.IsWalkable(3, 3).Should().BeFalse();
    }

    [Fact]
    public void Constructor_rejects_mismatched_grid_dimensions()
    {
        var solid = new bool[2, 3];

        var act = () => new GameMap(3, 3, solid, new Position(0, 0));

        act.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void Direction_GetDelta_returns_correct_offsets()
    {
        Direction.North.GetDelta().Should().Be((0, -1));
        Direction.South.GetDelta().Should().Be((0, 1));
        Direction.East.GetDelta().Should().Be((1, 0));
        Direction.West.GetDelta().Should().Be((-1, 0));
    }

    [Fact]
    public void Direction_TryParse_recognizes_valid_directions()
    {
        DirectionExtensions.TryParse("North").Should().Be(Direction.North);
        DirectionExtensions.TryParse("South").Should().Be(Direction.South);
        DirectionExtensions.TryParse("East").Should().Be(Direction.East);
        DirectionExtensions.TryParse("West").Should().Be(Direction.West);
    }

    [Fact]
    public void Direction_TryParse_returns_null_for_invalid_strings()
    {
        DirectionExtensions.TryParse("Northwest").Should().BeNull();
        DirectionExtensions.TryParse("north").Should().BeNull();
        DirectionExtensions.TryParse("").Should().BeNull();
    }
}
