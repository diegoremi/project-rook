using FluentAssertions;
using ProjectRook.Api.Sessions;
using ProjectRook.Domain;
using ProjectRook.Domain.Characters;
using ProjectRook.Game;
using ProjectRook.Game.Quests;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class SessionStoreTests
{
    private static GameMap CreateTestMap()
    {
        var solid = new bool[20, 15];
        return new GameMap(20, 15, solid, new Position(10, 8));
    }

    private static Dictionary<string, ItemDefinition> CreateItemDefinitions()
    {
        var backpack = new ItemDefinition(
            "worn-backpack", "Worn Backpack", "", ItemCategory.Container,
            20, false, 1, 5, 1, EquipmentSlot.Backpack, 0, 0, 0, 20);
        return new Dictionary<string, ItemDefinition> { ["worn-backpack"] = backpack };
    }

    private static Dictionary<string, QuestDefinition> CreateQuestDefinitions()
    {
        return new Dictionary<string, QuestDefinition>();
    }

    private static Character CreateTestCharacter(string name = "Tester", int x = 10, int y = 8)
    {
        DateTimeOffset now = DateTimeOffset.UtcNow;
        CharacterInventorySnapshot snapshot = CharacterInventorySerializer.CreateStartingSnapshot("worn-backpack", 20);
        (string equipmentJson, string backpackJson) = CharacterInventorySerializer.Serialize(snapshot);
        return Character.CreateNew(
            Guid.NewGuid(),
            name,
            new Position(x, y),
            100,
            equipmentJson,
            backpackJson,
            now);
    }

    [Fact]
    public void CreateForCharacter_assigns_unique_player_ids()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());

        GuestSession s1 = store.CreateForCharacter(CreateTestCharacter("Alpha"), "conn-1");
        GuestSession s2 = store.CreateForCharacter(CreateTestCharacter("Beta"), "conn-2");

        s1.PlayerId.Should().NotBe(s2.PlayerId);
    }

    [Fact]
    public void CreateForCharacter_uses_character_name_as_display_name()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());

        GuestSession session = store.CreateForCharacter(CreateTestCharacter("Test Hero"), "conn-1");

        session.DisplayName.Should().Be("Test Hero");
    }

    [Fact]
    public void CreateForCharacter_assigns_hex_color()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());

        GuestSession session = store.CreateForCharacter(CreateTestCharacter(), "conn-1");

        session.ColorHex.Should().StartWith("#");
        session.ColorHex.Should().HaveLength(7);
    }

    [Fact]
    public void CreateForCharacter_uses_character_position()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());

        GuestSession session = store.CreateForCharacter(CreateTestCharacter("Tester", x: 5, y: 7), "conn-1");

        session.Position.Should().Be(new Position(5, 7));
    }

    [Fact]
    public void CreateForCharacter_restores_backpack_from_character()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());

        GuestSession session = store.CreateForCharacter(CreateTestCharacter(), "conn-1");

        session.Inventory.Backpack.Capacity.Should().Be(20);
        session.Inventory.GetEquipment(EquipmentSlot.Backpack).Should().NotBeNull();
    }

    [Fact]
    public void TryGet_returns_session_for_existing_connection()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());
        store.CreateForCharacter(CreateTestCharacter(), "conn-1");

        bool found = store.TryGet("conn-1", out GuestSession? session);

        found.Should().BeTrue();
        session.Should().NotBeNull();
    }

    [Fact]
    public void TryGet_returns_false_for_unknown_connection()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());

        bool found = store.TryGet("unknown", out GuestSession? session);

        found.Should().BeFalse();
        session.Should().BeNull();
    }

    [Fact]
    public void GetAll_returns_all_active_sessions()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());
        store.CreateForCharacter(CreateTestCharacter("A"), "conn-1");
        store.CreateForCharacter(CreateTestCharacter("B"), "conn-2");
        store.CreateForCharacter(CreateTestCharacter("C"), "conn-3");

        IReadOnlyCollection<GuestSession> all = store.GetAll();

        all.Should().HaveCount(3);
    }

    [Fact]
    public void GetAllWithConnectionIds_returns_pairs()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());
        store.CreateForCharacter(CreateTestCharacter("A"), "conn-1");
        store.CreateForCharacter(CreateTestCharacter("B"), "conn-2");

        var pairs = store.GetAllWithConnectionIds();

        pairs.Should().HaveCount(2);
        pairs.Select(p => p.ConnectionId).Should().BeEquivalentTo(new[] { "conn-1", "conn-2" });
    }

    [Fact]
    public void GetConnectionId_finds_connection_by_player_id()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());
        GuestSession session = store.CreateForCharacter(CreateTestCharacter(), "conn-1");

        string? connId = store.GetConnectionId(session.PlayerId);

        connId.Should().Be("conn-1");
    }

    [Fact]
    public void GetConnectionId_returns_null_for_unknown_player()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());

        string? connId = store.GetConnectionId("nonexistent");

        connId.Should().BeNull();
    }

    [Fact]
    public void Remove_deletes_session()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());
        store.CreateForCharacter(CreateTestCharacter(), "conn-1");

        store.Remove("conn-1");

        store.TryGet("conn-1", out _).Should().BeFalse();
        store.GetAll().Should().BeEmpty();
    }

    [Fact]
    public void GetAll_after_remove_excludes_removed_session()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());
        store.CreateForCharacter(CreateTestCharacter("A"), "conn-1");
        store.CreateForCharacter(CreateTestCharacter("B"), "conn-2");

        store.Remove("conn-1");

        store.GetAll().Should().HaveCount(1);
    }

    [Fact]
    public void IsCharacterActive_reports_active_characters()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());
        Character character = CreateTestCharacter();

        store.IsCharacterActive(character.Id).Should().BeFalse();
        store.CreateForCharacter(character, "conn-1");
        store.IsCharacterActive(character.Id).Should().BeTrue();
        store.Remove("conn-1");
        store.IsCharacterActive(character.Id).Should().BeFalse();
    }

    [Fact]
    public void MarkDirty_and_TakeDirty_round_trip()
    {
        var store = new SessionStore(CreateTestMap(), CreateItemDefinitions(), CreateQuestDefinitions());
        store.CreateForCharacter(CreateTestCharacter("A"), "conn-1");
        store.CreateForCharacter(CreateTestCharacter("B"), "conn-2");
        store.MarkDirty("conn-1");
        store.MarkDirty("conn-2");

        IReadOnlyList<GuestSession> dirty = store.TakeDirtySessions();

        dirty.Should().HaveCount(2);
        store.TakeDirtySessions().Should().BeEmpty();
    }
}
