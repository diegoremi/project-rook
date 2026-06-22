using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using ProjectRook.Domain;
using ProjectRook.Domain.Banks;
using ProjectRook.Domain.Characters;
using ProjectRook.Game;
using ProjectRook.Game.Banks;
using ProjectRook.Infrastructure.Persistence;
using Xunit;

namespace ProjectRook.IntegrationTests;

[Collection("Postgres")]
public sealed class BankPersistenceIntegrationTests
{
    private readonly PostgresFixture _fixture;

    public BankPersistenceIntegrationTests(PostgresFixture fixture)
    {
        _fixture = fixture;
    }

    [SkippableFact]
    public async Task Bank_deposit_persists_across_repository_reload()
    {
        Skip.IfNot(_fixture.IsAvailable, "Docker/Postgres is not available for integration tests.");

        IReadOnlyDictionary<string, ItemDefinition> items = BuildItemDefinitions();
        Guid characterId;
        using (RookDbContext db = CreateDbContext())
        {
            Character character = CreateCharacter($"Bryn{Guid.NewGuid():N}".Substring(0, 32));
            db.Characters.Add(character);
            await db.SaveChangesAsync();
            characterId = character.Id;

            var service = new BankService(items);
            service.Deposit(characterId, "copper-coin", 100);

            Container bank = service.Get(characterId)!;
            BankStorage storage = new()
            {
                CharacterId = characterId,
                SlotsJson = BankStorageSerializer.Serialize(bank),
                Capacity = bank.Capacity,
                LastSavedAt = DateTimeOffset.UtcNow,
            };

            IBankRepository repo = new BankRepository(db);
            await repo.SaveAsync(storage);
        }

        using (RookDbContext db = CreateDbContext())
        {
            IBankRepository repo = new BankRepository(db);
            BankStorage? reloaded = await repo.GetAsync(characterId);

            reloaded.Should().NotBeNull();
            Container restored = BankStorageSerializer.Deserialize(reloaded!.SlotsJson, reloaded.Capacity);

            // 100 copper should have been auto-promoted to 1 silver.
            restored.CountQuantity("copper-coin").Should().Be(0);
            restored.CountQuantity("silver-coin").Should().Be(1);
        }
    }

    private static IReadOnlyDictionary<string, ItemDefinition> BuildItemDefinitions()
    {
        return new Dictionary<string, ItemDefinition>
        {
            ["copper-coin"] = new ItemDefinition("copper-coin", "Copper", "", ItemCategory.Coin, 0, true, 100, 1, 1, null, 0, 0, 0, 0),
            ["silver-coin"] = new ItemDefinition("silver-coin", "Silver", "", ItemCategory.Coin, 0, true, 100, 100, 100, null, 0, 0, 0, 0),
        };
    }

    private static Character CreateCharacter(string name)
    {
        DateTimeOffset now = DateTimeOffset.UtcNow;
        CharacterInventorySnapshot snapshot = CharacterInventorySerializer.CreateStartingSnapshot("worn-backpack", 20);
        (string equipmentJson, string backpackJson) = CharacterInventorySerializer.Serialize(snapshot);
        return Character.CreateNew(Guid.NewGuid(), name, new Position(5, 5), 100, equipmentJson, backpackJson, now);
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
