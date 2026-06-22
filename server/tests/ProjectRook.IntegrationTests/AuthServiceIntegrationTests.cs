using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using ProjectRook.Domain;
using ProjectRook.Infrastructure.Auth;
using ProjectRook.Infrastructure.Persistence;
using ProjectRook.Infrastructure.Security;
using Xunit;

namespace ProjectRook.IntegrationTests;

[Collection("Postgres")]
public sealed class AuthServiceIntegrationTests
{
    private readonly PostgresFixture _fixture;
    private readonly FakeClock _clock = new();

    public AuthServiceIntegrationTests(PostgresFixture fixture)
    {
        _fixture = fixture;
    }

    [SkippableFact]
    public async Task Register_and_login_round_trip_against_postgres()
    {
        Skip.IfNot(_fixture.IsAvailable, "Docker/Postgres is not available for integration tests.");

        using RookDbContext db = CreateDbContext();
        IPasswordHasher hasher = new Pbkdf2PasswordHasher();
        IAuthService service = new AuthService(db, hasher, _clock);

        AuthResult registered = await service.RegisterAsync("test@example.com", "supersecret", "Tester", default);
        registered.Success.Should().BeTrue();

        using RookDbContext db2 = CreateDbContext();
        IAuthService service2 = new AuthService(db2, hasher, _clock);
        AuthResult login = await service2.LoginAsync("TEST@example.com", "supersecret", default);
        login.Success.Should().BeTrue();
        login.AccountId.Should().Be(registered.AccountId);
    }

    [SkippableFact]
    public async Task Character_persists_in_postgres()
    {
        Skip.IfNot(_fixture.IsAvailable, "Docker/Postgres is not available for integration tests.");

        using RookDbContext db = CreateDbContext();
        ICharacterService service = new CharacterService(db, _clock);
        var hasher = new Pbkdf2PasswordHasher();
        IAuthService auth = new AuthService(db, hasher, _clock);

        AuthResult registered = await auth.RegisterAsync("owner@example.com", "supersecret", "Owner", default);
        CharacterCreationResult created = await service.CreateAsync(registered.AccountId!.Value, "Arin", new Position(5, 5), 100, default);
        created.Success.Should().BeTrue();

        using RookDbContext db2 = CreateDbContext();
        var loaded = await db2.Characters.AsNoTracking().FirstOrDefaultAsync(c => c.Id == created.CharacterId);
        loaded.Should().NotBeNull();
        loaded!.Name.Should().Be("Arin");
        loaded.X.Should().Be(5);
        loaded.Y.Should().Be(5);
        loaded.Health.Should().Be(100);
    }

    private RookDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<RookDbContext>()
            .UseNpgsql(_fixture.ConnectionString)
            .Options;
        var db = new RookDbContext(options);
        db.Database.Migrate();
        return db;
    }
}
