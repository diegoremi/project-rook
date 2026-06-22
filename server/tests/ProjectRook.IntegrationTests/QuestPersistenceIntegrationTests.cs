using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using ProjectRook.Api.Sessions;
using ProjectRook.Domain;
using ProjectRook.Domain.Characters;
using ProjectRook.Game;
using ProjectRook.Game.Progression;
using ProjectRook.Game.Quests;
using ProjectRook.Game.Skills;
using ProjectRook.Infrastructure.Persistence;
using Xunit;

namespace ProjectRook.IntegrationTests;

[Collection("Postgres")]
public sealed class QuestPersistenceIntegrationTests
{
    private readonly PostgresFixture _fixture;

    public QuestPersistenceIntegrationTests(PostgresFixture fixture)
    {
        _fixture = fixture;
    }

    [SkippableFact]
    public async Task Quest_progress_persists_through_save_and_reload()
    {
        Skip.IfNot(_fixture.IsAvailable, "Docker/Postgres is not available for integration tests.");

        var items = BuildItemDefinitions();
        var quests = new Dictionary<string, QuestDefinition>
        {
            ["cellar-infestation"] = BuildQuest(),
        };

        Guid characterId;
        using (RookDbContext db = CreateDbContext())
        {
            Character character = CreateCharacter($"Wren{Guid.NewGuid():N}".Substring(0, 32));
            db.Characters.Add(character);
            await db.SaveChangesAsync();
            characterId = character.Id;

            GuestSession session = new GuestSession(
                characterId, character.AccountId, "player-1", character.Name, "#ffffff",
                "harbor-village", new Position(5, 5), 100, 100, 0, 1,
                ExperienceTable.MaxCarryWeightFor(1),
                CreateInventory(items), new QuestLog(), new CharacterSkills());

            var service = new QuestService(quests);
            QuestProgressUpdate? accepted = service.Accept(session.Quests, "cellar-infestation", new SystemClock());
            accepted.Should().NotBeNull();

            var store = new SessionStore(CreateTestMap(), items, quests);
            store.CreateForCharacter(character, "conn-1");

            // Round-trip: write the session back to the entity, save, reload.
            session.WriteTo(character);
            await db.SaveChangesAsync();
        }

        using (RookDbContext db = CreateDbContext())
        {
            Character? reloaded = await db.Characters.AsNoTracking().FirstOrDefaultAsync(c => c.Id == characterId);
            reloaded.Should().NotBeNull();
            reloaded!.QuestsJson.Should().NotBeNullOrEmpty();

            GuestSession session2 = GuestSession.FromCharacter(reloaded, "#ffffff", items, quests);
            QuestProgress? progress = session2.Quests.Get("cellar-infestation");
            progress.Should().NotBeNull();
            progress!.State.Should().Be(QuestState.InProgress);
        }
    }

    private static GameMap CreateTestMap()
    {
        var solid = new bool[20, 15];
        return new GameMap(20, 15, solid, new Position(10, 8));
    }

    private static Dictionary<string, ItemDefinition> BuildItemDefinitions()
    {
        return new Dictionary<string, ItemDefinition>
        {
            ["worn-backpack"] = new ItemDefinition("worn-backpack", "Worn Backpack", "", ItemCategory.Container, 20, false, 1, 5, 1, EquipmentSlot.Backpack, 0, 0, 0, 20),
            ["beetle-shell"] = new ItemDefinition("beetle-shell", "Beetle Shell", "", ItemCategory.QuestItem, 2, true, 100, 0, 0, null, 0, 0, 0, 0),
        };
    }

    private static Inventory CreateInventory(IReadOnlyDictionary<string, ItemDefinition> items)
    {
        var inv = new Inventory(items);
        inv.EquipBackpack(new ItemStack("worn-backpack", 1));
        return inv;
    }

    private static Character CreateCharacter(string name)
    {
        DateTimeOffset now = DateTimeOffset.UtcNow;
        CharacterInventorySnapshot snapshot = CharacterInventorySerializer.CreateStartingSnapshot("worn-backpack", 20);
        (string equipmentJson, string backpackJson) = CharacterInventorySerializer.Serialize(snapshot);
        return Character.CreateNew(Guid.NewGuid(), name, new Position(5, 5), 100, equipmentJson, backpackJson, now);
    }

    private static QuestDefinition BuildQuest()
    {
        return new QuestDefinition(
            "cellar-infestation",
            "Cellar Infestation",
            "Clear the cellars.",
            "harbor-keeper",
            "harbor-keeper",
            new List<QuestObjectiveDefinition>
            {
                new("collect-shells", "Collect beetle shells", QuestObjectiveType.CollectItem, "beetle-shell", 5),
            },
            new List<QuestRewardDefinition>(),
            new List<QuestUnlockDefinition>());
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
