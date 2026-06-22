namespace ProjectRook.Game;

public interface IRandom
{
    int Next(int minValue, int maxValue);
    double NextDouble();
}

public sealed class SystemRandom : IRandom
{
    private readonly Random _random = new();

    public int Next(int minValue, int maxValue)
    {
        return _random.Next(minValue, maxValue);
    }

    public double NextDouble()
    {
        return _random.NextDouble();
    }
}
