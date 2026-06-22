namespace ProjectRook.Domain;

public sealed class MovementHandler
{
    private readonly MovementValidator _validator = new();
    private readonly IClock _clock;
    private readonly TimeSpan _cooldown;

    public MovementHandler(IClock clock, TimeSpan cooldown)
    {
        _clock = clock;
        _cooldown = cooldown;
    }

    public MovementResult TryMove(GameMap map, Position current, Direction direction, DateTimeOffset lastMoveAt)
    {
        DateTimeOffset now = _clock.UtcNow;

        if (now - lastMoveAt < _cooldown)
        {
            return MovementResult.Fail("Movement cooldown active.");
        }

        return _validator.Validate(map, current, direction);
    }
}
