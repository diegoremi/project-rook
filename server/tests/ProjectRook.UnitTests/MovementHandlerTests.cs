using FluentAssertions;
using ProjectRook.Domain;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class MovementHandlerTests
{
    private static GameMap CreateTestMap()
    {
        var solid = new bool[5, 5];
        return new GameMap(5, 5, solid, new Position(1, 1));
    }

    [Fact]
    public void Move_within_cooldown_is_rejected()
    {
        var clock = new FakeClock();
        var handler = new MovementHandler(clock, TimeSpan.FromMilliseconds(200));
        GameMap map = CreateTestMap();
        DateTimeOffset lastMove = clock.UtcNow;

        clock.Advance(TimeSpan.FromMilliseconds(100));

        MovementResult result = handler.TryMove(map, new Position(1, 1), Direction.East, lastMove);

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Contain("cooldown");
    }

    [Fact]
    public void Move_after_cooldown_expires_succeeds()
    {
        var clock = new FakeClock();
        var handler = new MovementHandler(clock, TimeSpan.FromMilliseconds(200));
        GameMap map = CreateTestMap();
        DateTimeOffset lastMove = clock.UtcNow;

        clock.Advance(TimeSpan.FromMilliseconds(201));

        MovementResult result = handler.TryMove(map, new Position(1, 1), Direction.East, lastMove);

        result.IsSuccess.Should().BeTrue();
        result.NewPosition.Should().Be(new Position(2, 1));
    }

    [Fact]
    public void Move_at_exact_cooldown_boundary_succeeds()
    {
        var clock = new FakeClock();
        var handler = new MovementHandler(clock, TimeSpan.FromMilliseconds(200));
        GameMap map = CreateTestMap();
        DateTimeOffset lastMove = clock.UtcNow;

        clock.Advance(TimeSpan.FromMilliseconds(200));

        MovementResult result = handler.TryMove(map, new Position(1, 1), Direction.East, lastMove);

        result.IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void First_move_with_no_prior_cooldown_succeeds()
    {
        var clock = new FakeClock();
        var handler = new MovementHandler(clock, TimeSpan.FromMilliseconds(200));
        GameMap map = CreateTestMap();

        MovementResult result = handler.TryMove(map, new Position(1, 1), Direction.East, DateTimeOffset.MinValue);

        result.IsSuccess.Should().BeTrue();
        result.NewPosition.Should().Be(new Position(2, 1));
    }

    [Fact]
    public void Blocked_tile_still_rejected_even_without_cooldown()
    {
        var clock = new FakeClock();
        var handler = new MovementHandler(clock, TimeSpan.FromMilliseconds(200));
        var solid = new bool[5, 5];
        solid[2, 1] = true;
        var map = new GameMap(5, 5, solid, new Position(1, 1));

        MovementResult result = handler.TryMove(map, new Position(1, 1), Direction.East, DateTimeOffset.MinValue);

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Contain("blocked");
    }
}
