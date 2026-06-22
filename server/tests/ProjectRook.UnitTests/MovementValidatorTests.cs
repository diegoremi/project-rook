using FluentAssertions;
using ProjectRook.Domain;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class MovementValidatorTests
{
    private readonly MovementValidator _validator = new();

    private static GameMap CreateTestMap()
    {
        var solid = new bool[5, 5];
        solid[2, 2] = true; // a wall in the center
        return new GameMap(5, 5, solid, new Position(0, 0));
    }

    [Fact]
    public void Valid_movement_to_walkable_tile_succeeds()
    {
        GameMap map = CreateTestMap();
        var current = new Position(1, 1);

        MovementResult result = _validator.Validate(map, current, Direction.East);

        result.IsSuccess.Should().BeTrue();
        result.NewPosition.Should().Be(new Position(2, 1));
        result.Reason.Should().BeNull();
    }

    [Fact]
    public void Movement_into_blocked_tile_fails()
    {
        GameMap map = CreateTestMap();
        var current = new Position(2, 1);

        MovementResult result = _validator.Validate(map, current, Direction.South);

        result.IsSuccess.Should().BeFalse();
        result.NewPosition.Should().BeNull();
        result.Reason.Should().Contain("blocked");
    }

    [Fact]
    public void Movement_past_map_boundary_fails()
    {
        GameMap map = CreateTestMap();
        var current = new Position(0, 0);

        MovementResult result = _validator.Validate(map, current, Direction.West);

        result.IsSuccess.Should().BeFalse();
        result.NewPosition.Should().BeNull();
        result.Reason.Should().Contain("out of bounds");
    }

    [Fact]
    public void Movement_north_past_top_boundary_fails()
    {
        GameMap map = CreateTestMap();
        var current = new Position(2, 0);

        MovementResult result = _validator.Validate(map, current, Direction.North);

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Contain("out of bounds");
    }

    [Fact]
    public void Movement_south_past_bottom_boundary_fails()
    {
        GameMap map = CreateTestMap();
        var current = new Position(2, 4);

        MovementResult result = _validator.Validate(map, current, Direction.South);

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Contain("out of bounds");
    }

    [Fact]
    public void Movement_east_past_right_boundary_fails()
    {
        GameMap map = CreateTestMap();
        var current = new Position(4, 2);

        MovementResult result = _validator.Validate(map, current, Direction.East);

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Contain("out of bounds");
    }

    [Fact]
    public void Movement_in_each_orthogonal_direction_computes_correct_target()
    {
        GameMap map = CreateTestMap();
        var center = new Position(1, 1);

        _validator.Validate(map, center, Direction.North).NewPosition.Should().Be(new Position(1, 0));
        _validator.Validate(map, center, Direction.South).NewPosition.Should().Be(new Position(1, 2));
        _validator.Validate(map, center, Direction.East).NewPosition.Should().Be(new Position(2, 1));
        _validator.Validate(map, center, Direction.West).NewPosition.Should().Be(new Position(0, 1));
    }
}
