using ProjectRook.Domain.Characters;

namespace ProjectRook.Domain.Accounts;

public sealed class AccountSession
{
    public string Token { get; set; } = string.Empty;
    public Guid AccountId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }

    public bool IsExpired(DateTimeOffset now) => now >= ExpiresAt;

    public static AccountSession Create(Guid accountId, TimeSpan lifetime, DateTimeOffset now)
    {
        return new AccountSession
        {
            Token = $"sess-{Guid.NewGuid():N}",
            AccountId = accountId,
            CreatedAt = now,
            ExpiresAt = now + lifetime,
        };
    }
}
