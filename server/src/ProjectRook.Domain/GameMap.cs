namespace ProjectRook.Domain;

public sealed class GameMap
{
    private readonly bool[,] _solid;

    public int Width { get; }
    public int Height { get; }
    public Position SpawnPosition { get; }

    public GameMap(int width, int height, bool[,] solid, Position spawnPosition)
    {
        if (width <= 0)
        {
            throw new ArgumentException("Width must be positive.", nameof(width));
        }

        if (height <= 0)
        {
            throw new ArgumentException("Height must be positive.", nameof(height));
        }

        if (solid.GetLength(0) != width || solid.GetLength(1) != height)
        {
            throw new ArgumentException("Solid grid dimensions must match map dimensions.", nameof(solid));
        }

        Width = width;
        Height = height;
        _solid = solid;
        SpawnPosition = spawnPosition;
    }

    public bool InBounds(int x, int y)
    {
        return x >= 0 && x < Width && y >= 0 && y < Height;
    }

    public bool IsSolid(int x, int y)
    {
        if (!InBounds(x, y))
        {
            return true;
        }

        return _solid[x, y];
    }

    public bool IsWalkable(int x, int y)
    {
        return InBounds(x, y) && !_solid[x, y];
    }
}
