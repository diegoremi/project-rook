namespace ProjectRook.Domain;

public readonly record struct Position(int X, int Y)
{
    public static Position Offset(Position origin, int deltaX, int deltaY)
    {
        return new Position(origin.X + deltaX, origin.Y + deltaY);
    }
}
