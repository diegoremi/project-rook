namespace ProjectRook.Domain;

public sealed class ChatRateLimiter
{
    private readonly IClock _clock;
    private readonly TimeSpan _minInterval;

    public ChatRateLimiter(IClock clock, TimeSpan minInterval)
    {
        if (minInterval < TimeSpan.Zero)
        {
            throw new ArgumentException("Minimum interval must be non-negative.", nameof(minInterval));
        }

        _clock = clock;
        _minInterval = minInterval;
    }

    public bool CanSend(DateTimeOffset lastMessageAt)
    {
        return _clock.UtcNow - lastMessageAt >= _minInterval;
    }
}
