namespace ProjectRook.Domain;

public sealed class MovementValidator
{
    public MovementResult Validate(GameMap map, Position current, Direction direction)
    {
        (int deltaX, int deltaY) = direction.GetDelta();
        Position target = Position.Offset(current, deltaX, deltaY);

        if (!map.InBounds(target.X, target.Y))
        {
            return MovementResult.Fail("Target tile is out of bounds.");
        }

        if (map.IsSolid(target.X, target.Y))
        {
            return MovementResult.Fail("Target tile is blocked.");
        }

        return MovementResult.Success(target);
    }
}
