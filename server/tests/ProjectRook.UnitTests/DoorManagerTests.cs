using FluentAssertions;
using ProjectRook.Domain;
using ProjectRook.Game;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class DoorManagerTests
{
    [Fact]
    public void Blocks_returns_true_for_locked_door_tile()
    {
        var doors = new DoorManager(new[]
        {
            new DoorPlacement("old-cellar-door", new Position(5, 3), "Old Cellar Door"),
        });

        doors.Blocks(new Position(5, 3)).Should().BeTrue();
    }

    [Fact]
    public void Blocks_returns_false_for_unrelated_tile()
    {
        var doors = new DoorManager(new[]
        {
            new DoorPlacement("old-cellar-door", new Position(5, 3), "Old Cellar Door"),
        });

        doors.Blocks(new Position(0, 0)).Should().BeFalse();
    }

    [Fact]
    public void Unlock_removes_door_blocking()
    {
        var doors = new DoorManager(new[]
        {
            new DoorPlacement("old-cellar-door", new Position(5, 3), "Old Cellar Door"),
        });

        doors.Unlock("old-cellar-door");

        doors.IsUnlocked("old-cellar-door").Should().BeTrue();
        doors.Blocks(new Position(5, 3)).Should().BeFalse();
    }

    [Fact]
    public void Unlock_returns_false_for_unknown_door()
    {
        var doors = new DoorManager(new[]
        {
            new DoorPlacement("old-cellar-door", new Position(5, 3), "Old Cellar Door"),
        });

        doors.Unlock("not-a-door").Should().BeFalse();
    }

    [Fact]
    public void GetDoorIdAt_returns_id_or_null()
    {
        var doors = new DoorManager(new[]
        {
            new DoorPlacement("a", new Position(2, 2), "A"),
            new DoorPlacement("b", new Position(3, 3), "B"),
        });

        doors.GetDoorIdAt(new Position(2, 2)).Should().Be("a");
        doors.GetDoorIdAt(new Position(0, 0)).Should().BeNull();
    }

    [Fact]
    public void Initially_unlocked_doors_do_not_block()
    {
        var doors = new DoorManager(
            new[]
            {
                new DoorPlacement("mine-door", new Position(10, 10), "Mine Door"),
                new DoorPlacement("ruins-door", new Position(20, 20), "Ruins Door"),
            },
            new[] { "mine-door" });

        doors.Blocks(new Position(10, 10)).Should().BeFalse();
        doors.Blocks(new Position(20, 20)).Should().BeTrue();
        doors.IsUnlocked("mine-door").Should().BeTrue();
        doors.IsUnlocked("ruins-door").Should().BeFalse();
    }

    [Fact]
    public void Unknown_initially_unlocked_ids_are_ignored()
    {
        var doors = new DoorManager(
            new[]
            {
                new DoorPlacement("a", new Position(1, 1), "A"),
            },
            new[] { "a", "", "not-a-door" });

        doors.IsUnlocked("a").Should().BeTrue();
        doors.Blocks(new Position(1, 1)).Should().BeFalse();
    }
}
