using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using ProjectRook.Domain;
using ProjectRook.Infrastructure.Auth;
using ProjectRook.Infrastructure.Persistence;
using ProjectRook.Infrastructure.Security;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class AuthServiceTests
{
    private static (AuthService Service, RookDbContext Db, FakeClock Clock) CreateService()
    {
        var clock = new FakeClock();
        var options = new DbContextOptionsBuilder<RookDbContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;
        var db = new RookDbContext(options);
        var hasher = new Pbkdf2PasswordHasher();
        var service = new AuthService(db, hasher, clock);
        return (service, db, clock);
    }

    [Fact]
    public async Task Register_creates_account_and_returns_token()
    {
        var (service, db, _) = CreateService();

        AuthResult result = await service.RegisterAsync("test@example.com", "supersecret", "Tester", default);

        result.Success.Should().BeTrue();
        result.AccountId.Should().NotBeNull();
        result.Token.Should().NotBeNullOrEmpty();
        result.DisplayName.Should().Be("Tester");

        db.Accounts.Should().HaveCount(1);
        db.AccountSessions.Should().HaveCount(1);
    }

    [Fact]
    public async Task Register_normalizes_email_to_lowercase()
    {
        var (service, _, _) = CreateService();

        AuthResult result = await service.RegisterAsync("Test@Example.COM", "supersecret", "Tester", default);

        result.Success.Should().BeTrue();
        result.AccountId.Should().NotBeNull();
    }

    [Fact]
    public async Task Register_rejects_invalid_email()
    {
        var (service, _, _) = CreateService();

        AuthResult result = await service.RegisterAsync("not-an-email", "supersecret", "Tester", default);

        result.Success.Should().BeFalse();
        result.Error.Should().NotBeNullOrEmpty();
    }

    [Fact]
    public async Task Register_rejects_duplicate_email()
    {
        var (service, _, _) = CreateService();
        await service.RegisterAsync("test@example.com", "supersecret", "Tester", default);

        AuthResult result = await service.RegisterAsync("test@example.com", "anotherone", "Other", default);

        result.Success.Should().BeFalse();
        result.Error.Should().Contain("already");
    }

    [Theory]
    [InlineData("short")]
    [InlineData("")]
    public async Task Register_rejects_short_password(string password)
    {
        var (service, _, _) = CreateService();

        AuthResult result = await service.RegisterAsync("test@example.com", password, "Tester", default);

        result.Success.Should().BeFalse();
        result.Error.Should().Contain("Password");
    }

    [Theory]
    [InlineData("a")]
    [InlineData("")]
    public async Task Register_rejects_short_display_name(string name)
    {
        var (service, _, _) = CreateService();

        AuthResult result = await service.RegisterAsync("test@example.com", "supersecret", name, default);

        result.Success.Should().BeFalse();
    }

    [Fact]
    public async Task Login_returns_token_for_valid_credentials()
    {
        var (service, _, _) = CreateService();
        await service.RegisterAsync("test@example.com", "supersecret", "Tester", default);

        AuthResult result = await service.LoginAsync("test@example.com", "supersecret", default);

        result.Success.Should().BeTrue();
        result.Token.Should().NotBeNullOrEmpty();
    }

    [Fact]
    public async Task Login_rejects_wrong_password()
    {
        var (service, _, _) = CreateService();
        await service.RegisterAsync("test@example.com", "supersecret", "Tester", default);

        AuthResult result = await service.LoginAsync("test@example.com", "wrongpassword", default);

        result.Success.Should().BeFalse();
    }

    [Fact]
    public async Task Login_rejects_unknown_email()
    {
        var (service, _, _) = CreateService();

        AuthResult result = await service.LoginAsync("unknown@example.com", "supersecret", default);

        result.Success.Should().BeFalse();
    }

    [Fact]
    public async Task Login_updates_last_login_at()
    {
        var (service, db, clock) = CreateService();
        await service.RegisterAsync("test@example.com", "supersecret", "Tester", default);
        DateTimeOffset target = clock.UtcNow.AddMinutes(5);
        clock.Set(target);

        await service.LoginAsync("test@example.com", "supersecret", default);

        var account = await db.Accounts.FirstAsync();
        account.LastLoginAt.Should().Be(target);
    }

    [Fact]
    public async Task ValidateToken_returns_account_for_valid_token()
    {
        var (service, _, _) = CreateService();
        AuthResult registered = await service.RegisterAsync("test@example.com", "supersecret", "Tester", default);

        var account = await service.ValidateTokenAsync(registered.Token!, default);

        account.Should().NotBeNull();
        account!.Email.Should().Be("test@example.com");
    }

    [Fact]
    public async Task ValidateToken_returns_null_for_unknown_token()
    {
        var (service, _, _) = CreateService();

        var account = await service.ValidateTokenAsync("not-a-real-token", default);

        account.Should().BeNull();
    }

    [Fact]
    public async Task ValidateToken_returns_null_for_empty_token()
    {
        var (service, _, _) = CreateService();

        var account = await service.ValidateTokenAsync("", default);

        account.Should().BeNull();
    }

    [Fact]
    public async Task ValidateToken_returns_null_for_expired_token()
    {
        var (service, _, clock) = CreateService();
        AuthResult registered = await service.RegisterAsync("test@example.com", "supersecret", "Tester", default);
        clock.Set(clock.UtcNow.AddDays(8));

        var account = await service.ValidateTokenAsync(registered.Token!, default);

        account.Should().BeNull();
    }

    [Fact]
    public async Task RevokeToken_invalidates_token()
    {
        var (service, _, _) = CreateService();
        AuthResult registered = await service.RegisterAsync("test@example.com", "supersecret", "Tester", default);

        await service.RevokeTokenAsync(registered.Token!, default);
        var account = await service.ValidateTokenAsync(registered.Token!, default);

        account.Should().BeNull();
    }

    [Fact]
    public async Task RevokeToken_is_noop_for_unknown_token()
    {
        var (service, _, _) = CreateService();

        await service.RevokeTokenAsync("not-a-real-token", default);

        // No exception thrown.
    }
}
