using ProjectRook.Domain;

namespace ProjectRook.UnitTests;

public sealed class FakeClock : IClock
{
    private DateTimeOffset _now = DateTimeOffset.UtcNow;

    public DateTimeOffset UtcNow => _now;

    public void Advance(TimeSpan delta)
    {
        _now = _now.Add(delta);
    }

    public void Set(DateTimeOffset value)
    {
        _now = value;
    }

    public void SetTime(TimeSpan offsetFromStart)
    {
        _now = DateTimeOffset.UtcNow + offsetFromStart;
    }
}
