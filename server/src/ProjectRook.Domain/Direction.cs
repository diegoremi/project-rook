namespace ProjectRook.Domain;

public enum Direction
{
    North,
    South,
    East,
    West,
}

public static class DirectionExtensions
{
    public static (int DeltaX, int DeltaY) GetDelta(this Direction direction)
    {
        return direction switch
        {
            Direction.North => (0, -1),
            Direction.South => (0, 1),
            Direction.East => (1, 0),
            Direction.West => (-1, 0),
            _ => throw new ArgumentOutOfRangeException(nameof(direction), direction, "Unknown direction"),
        };
    }

    public static Direction? TryParse(string value)
    {
        return value switch
        {
            "North" => Direction.North,
            "South" => Direction.South,
            "East" => Direction.East,
            "West" => Direction.West,
            _ => null,
        };
    }
}
