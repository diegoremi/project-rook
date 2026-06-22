namespace ProjectRook.Domain;

public static class InterestArea
{
    public static bool IsInRange(Position a, Position b, int radius)
    {
        if (radius < 0)
        {
            throw new ArgumentException("Radius must be non-negative.", nameof(radius));
        }

        int dx = Math.Abs(a.X - b.X);
        int dy = Math.Abs(a.Y - b.Y);
        return dx <= radius && dy <= radius;
    }

    public static IReadOnlyList<T> FilterInRange<T>(Position source, int radius, IEnumerable<T> items, Func<T, Position> getPosition)
    {
        List<T> result = new();
        foreach (T item in items)
        {
            Position pos = getPosition(item);
            if (IsInRange(source, pos, radius))
            {
                result.Add(item);
            }
        }
        return result;
    }
}
