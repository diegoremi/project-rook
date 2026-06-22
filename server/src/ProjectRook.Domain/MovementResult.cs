namespace ProjectRook.Domain;

public readonly record struct MovementResult(bool IsSuccess, Position? NewPosition, string? Reason)
{
    public static MovementResult Success(Position newPosition)
    {
        return new MovementResult(true, newPosition, null);
    }

    public static MovementResult Fail(string reason)
    {
        return new MovementResult(false, null, reason);
    }
}
