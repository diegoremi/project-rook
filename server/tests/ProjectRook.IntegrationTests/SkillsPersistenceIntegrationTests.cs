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
public sealed class SkillsPersistenceIntegrationTests
{
    private readonly PostgresFixture _fixture;

    public SkillsPersistenceIntegrationTests(PostgresFixture fixture)
    {
        _fixture = fixture;
    }

    [SkippableFact]
    public async Task Skills_persist_through_save_and_reload()
    {
        Skip.IfNot(_fixture.IsAvailable, "Docker/Postgres is not available for integration tests.");

        var items = BuildItemDefinitions();
        var quests = new Dictionary<string, QuestDefinition>();

        Guid characterId;
        using (RookDbContext db = CreateDbContext())
        {
            Character character = CreateCharacter($"Sable{Guid.NewGuid():N}".Substring(0, 32));
            db.Characters.Add(character);
            await db.SaveChangesAsync();
            characterId = character.Id;

            GuestSession session = new GuestSession(
                character.Id, character.AccountId, "player-1", character.Name, "#ffffff",
                "harbor-village", new Position(5, 5), 100, 100, 0, 1,
                ExperienceTable.MaxCarryWeightFor(1),
                CreateInventory(items), new QuestLog(), new CharacterSkills());

            SkillService.ApplyProgress(session.Skills, SkillType.Sword, 75);
            SkillService.ApplyProgress(session.Skills, SkillType.Shielding, 1);

            var store = new SessionStore(CreateTestMap(), items, quests);
            store.CreateForCharacter(character, "conn-1");

            session.WriteTo(character);
            await db.SaveChangesAsync();
        }

        using (RookDbContext db = CreateDbContext())
        {
            Character? reloaded = await db.Characters.AsNoTracking().FirstOrDefaultAsync(c => c.Id == characterId);
            reloaded.Should().NotBeNull();
            reloaded!.SkillsJson.Should().NotBeNullOrEmpty();

            GuestSession session2 = GuestSession.FromCharacter(reloaded, "#ffffff", items, quests);
            SkillProgress sword = session2.Skills.Get(SkillType.Sword);
            sword.Progress.Should().Be(75);
            sword.Level.Should().Be(2);
            SkillProgress shielding = session2.Skills.Get(SkillType.Shielding);
            shielding.Progress.Should().Be(1);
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
