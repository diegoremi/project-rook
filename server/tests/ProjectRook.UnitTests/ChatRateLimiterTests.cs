using FluentAssertions;
using ProjectRook.Domain;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class ChatRateLimiterTests
{
    [Fact]
    public void First_message_with_no_prior_history_is_allowed()
    {
        var clock = new FakeClock();
        var limiter = new ChatRateLimiter(clock, TimeSpan.FromMilliseconds(500));

        limiter.CanSend(DateTimeOffset.MinValue).Should().BeTrue();
    }

    [Fact]
    public void Message_within_interval_is_rejected()
    {
        var clock = new FakeClock();
        var limiter = new ChatRateLimiter(clock, TimeSpan.FromMilliseconds(500));
        DateTimeOffset lastMessage = clock.UtcNow;

        clock.Advance(TimeSpan.FromMilliseconds(200));

        limiter.CanSend(lastMessage).Should().BeFalse();
    }

    [Fact]
    public void Message_at_exact_interval_boundary_is_allowed()
    {
        var clock = new FakeClock();
        var limiter = new ChatRateLimiter(clock, TimeSpan.FromMilliseconds(500));
        DateTimeOffset lastMessage = clock.UtcNow;

        clock.Advance(TimeSpan.FromMilliseconds(500));

        limiter.CanSend(lastMessage).Should().BeTrue();
    }

    [Fact]
    public void Message_after_interval_is_allowed()
    {
        var clock = new FakeClock();
        var limiter = new ChatRateLimiter(clock, TimeSpan.FromMilliseconds(500));
        DateTimeOffset lastMessage = clock.UtcNow;

        clock.Advance(TimeSpan.FromMilliseconds(501));

        limiter.CanSend(lastMessage).Should().BeTrue();
    }

    [Fact]
    public void Zero_interval_always_allows()
    {
        var clock = new FakeClock();
        var limiter = new ChatRateLimiter(clock, TimeSpan.Zero);
        DateTimeOffset lastMessage = clock.UtcNow;

        limiter.CanSend(lastMessage).Should().BeTrue();
    }

    [Fact]
    public void Negative_interval_throws()
    {
        var clock = new FakeClock();
        var act = () => new ChatRateLimiter(clock, TimeSpan.FromMilliseconds(-1));
        act.Should().Throw<ArgumentException>();
    }
}
