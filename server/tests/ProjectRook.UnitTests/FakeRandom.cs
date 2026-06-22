namespace ProjectRook.UnitTests;

public sealed class FakeRandom : ProjectRook.Game.IRandom
{
    private readonly int[] _values;
    private readonly double[] _doubleValues;
    private int _index;
    private int _doubleIndex;

    public FakeRandom(params int[] values)
    {
        _values = values;
        _doubleValues = [];
        _index = 0;
        _doubleIndex = 0;
    }

    public FakeRandom WithDoubles(params double[] doubleValues)
    {
        return new FakeRandom(_values, doubleValues);
    }

    private FakeRandom(int[] values, double[] doubleValues)
    {
        _values = values;
        _doubleValues = doubleValues;
        _index = 0;
        _doubleIndex = 0;
    }

    public int Next(int minValue, int maxValue)
    {
        if (_index >= _values.Length)
        {
            return minValue;
        }

        return _values[_index++];
    }

    public double NextDouble()
    {
        if (_doubleIndex >= _doubleValues.Length)
        {
            return 0.0;
        }

        return _doubleValues[_doubleIndex++];
    }
}
