using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using ProjectRook.Domain;
using ProjectRook.Domain.Characters;
using ProjectRook.Infrastructure.Auth;
using ProjectRook.Infrastructure.Persistence;
using ProjectRook.Infrastructure.Security;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class CharacterServiceTests
{
    private static (CharacterService Service, RookDbContext Db, FakeClock Clock) CreateService()
    {
        var clock = new FakeClock();
        var options = new DbContextOptionsBuilder<RookDbContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;
        var db = new RookDbContext(options);
        var service = new CharacterService(db, clock);
        return (service, db, clock);
    }

    private static async Task<Guid> RegisterAccountAsync(RookDbContext db, FakeClock clock, string email = "owner@example.com")
    {
        var hasher = new Pbkdf2PasswordHasher();
        var auth = new AuthService(db, hasher, clock);
        AuthResult result = await auth.RegisterAsync(email, "supersecret", "Owner", default);
        return result.AccountId!.Value;
    }

    [Fact]
    public async Task Create_persists_character_with_starting_inventory()
    {
        var (service, db, _) = CreateService();
        Guid accountId = await RegisterAccountAsync(db, service.GetType().GetProperty("Clock") is null ? new FakeClock() : new FakeClock());

        CharacterCreationResult result = await service.CreateAsync(accountId, "Arin", new Position(10, 10), 100, default);

        result.Success.Should().BeTrue();
        result.CharacterId.Should().NotBeNull();

        Character? character = await db.Characters.FirstOrDefaultAsync();
        character.Should().NotBeNull();
        character!.Health.Should().Be(100);
        character.MaxHealth.Should().Be(100);
        character.Level.Should().Be(1);
        character.Experience.Should().Be(0);
        character.X.Should().Be(10);
        character.Y.Should().Be(10);
        character.EquipmentJson.Should().Contain("worn-backpack");
        character.BackpackJson.Should().Contain("capacity");
    }

    [Fact]
    public async Task Create_rejects_duplicate_names_case_insensitive()
    {
        var (service, db, _) = CreateService();
        Guid accountId = await RegisterAccountAsync(db, new FakeClock());
        await service.CreateAsync(accountId, "Arin", new Position(10, 10), 100, default);

        CharacterCreationResult result = await service.CreateAsync(accountId, "ARIN", new Position(10, 10), 100, default);

        result.Success.Should().BeFalse();
    }

    [Theory]
    [InlineData("ab")]
    [InlineData("1abc")]
    [InlineData("has$ymbol")]
    [InlineData("")]
    public async Task Create_rejects_invalid_names(string name)
    {
        var (service, db, _) = CreateService();
        Guid accountId = await RegisterAccountAsync(db, new FakeClock());

        CharacterCreationResult result = await service.CreateAsync(accountId, name, new Position(10, 10), 100, default);

        result.Success.Should().BeFalse();
    }

    [Fact]
    public async Task List_returns_only_characters_of_account()
    {
        var (service, db, clock) = CreateService();
        Guid accountA = await RegisterAccountAsync(db, clock, "a@example.com");
        Guid accountB = await RegisterAccountAsync(db, clock, "b@example.com");

        await service.CreateAsync(accountA, "Alpha", new Position(1, 1), 100, default);
        await service.CreateAsync(accountA, "Beta", new Position(2, 2), 100, default);
        await service.CreateAsync(accountB, "Gamma", new Position(3, 3), 100, default);

        IReadOnlyList<CharacterSummary> aList = await service.ListAsync(accountA, default);
        IReadOnlyList<CharacterSummary> bList = await service.ListAsync(accountB, default);

        aList.Should().HaveCount(2);
        bList.Should().HaveCount(1);
    }

    [Fact]
    public async Task Load_returns_character_for_owner()
    {
        var (service, db, clock) = CreateService();
        Guid accountId = await RegisterAccountAsync(db, clock);
        CharacterCreationResult created = await service.CreateAsync(accountId, "Arin", new Position(10, 10), 100, default);

        CharacterLoadResult result = await service.LoadAsync(accountId, created.CharacterId!.Value, default);

        result.Success.Should().BeTrue();
        result.Character.Should().NotBeNull();
    }

    [Fact]
    public async Task Load_rejects_non_owner()
    {
        var (service, db, clock) = CreateService();
        Guid accountA = await RegisterAccountAsync(db, clock, "a@example.com");
        Guid accountB = await RegisterAccountAsync(db, clock, "b@example.com");
        CharacterCreationResult created = await service.CreateAsync(accountA, "Arin", new Position(10, 10), 100, default);

        CharacterLoadResult result = await service.LoadAsync(accountB, created.CharacterId!.Value, default);

        result.Success.Should().BeFalse();
    }

    [Fact]
    public async Task SaveAsync_updates_last_saved_at()
    {
        var (service, db, clock) = CreateService();
        Guid accountId = await RegisterAccountAsync(db, clock);
        CharacterCreationResult created = await service.CreateAsync(accountId, "Arin", new Position(10, 10), 100, default);
        Character? character = await db.Characters.FirstAsync();
        DateTimeOffset target = clock.UtcNow.AddMinutes(2);
        clock.Set(target);

        character.X = 5;
        await service.SaveAsync(character, default);

        Character? reloaded = await db.Characters.FirstAsync();
        reloaded.X.Should().Be(5);
        reloaded.LastSavedAt.Should().Be(target);
    }

    [Fact]
    public async Task Delete_removes_character()
    {
        var (service, db, clock) = CreateService();
        Guid accountId = await RegisterAccountAsync(db, clock);
        CharacterCreationResult created = await service.CreateAsync(accountId, "Arin", new Position(10, 10), 100, default);

        bool deleted = await service.DeleteAsync(accountId, created.CharacterId!.Value, default);

        deleted.Should().BeTrue();
        (await db.Characters.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Delete_rejects_non_owner()
    {
        var (service, db, clock) = CreateService();
        Guid accountA = await RegisterAccountAsync(db, clock, "a@example.com");
        Guid accountB = await RegisterAccountAsync(db, clock, "b@example.com");
        CharacterCreationResult created = await service.CreateAsync(accountA, "Arin", new Position(10, 10), 100, default);

        bool deleted = await service.DeleteAsync(accountB, created.CharacterId!.Value, default);

        deleted.Should().BeFalse();
        (await db.Characters.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task IsNameTakenAsync_detects_existing_name()
    {
        var (service, db, clock) = CreateService();
        Guid accountId = await RegisterAccountAsync(db, clock);
        await service.CreateAsync(accountId, "Arin", new Position(10, 10), 100, default);

        (await service.IsNameTakenAsync("Arin", default)).Should().BeTrue();
        (await service.IsNameTakenAsync("arin", default)).Should().BeTrue();
        (await service.IsNameTakenAsync("Beta", default)).Should().BeFalse();
    }
}
