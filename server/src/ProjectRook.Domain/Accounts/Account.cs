namespace ProjectRook.Domain.Accounts;

public sealed class Account
{
    public Guid Id { get; set; }
    public string Email { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string PasswordSalt { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LastLoginAt { get; set; }

    public static Account Create(
        string email,
        string displayName,
        string passwordHash,
        string passwordSalt,
        DateTimeOffset createdAt)
    {
        return new Account
        {
            Id = Guid.NewGuid(),
            Email = email,
            DisplayName = displayName,
            PasswordHash = passwordHash,
            PasswordSalt = passwordSalt,
            CreatedAt = createdAt,
        };
    }
}
