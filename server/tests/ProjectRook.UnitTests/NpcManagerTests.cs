using FluentAssertions;
using ProjectRook.Domain;
using ProjectRook.Game.Npcs;
using Xunit;

namespace ProjectRook.UnitTests;

public class NpcManagerTests
{
    private static NpcInstance MakeNpc(string id, int x, int y)
    {
        var def = new NpcDefinition(
            id,
            $"Npc {id}",
            "#cccccc",
            "Hi.",
            new Dictionary<string, string>(),
            ShopId: null);
        return new NpcInstance(id, def, new Position(x, y));
    }

    [Fact]
    public void Register_adds_npc()
    {
        var manager = new NpcManager();
        manager.Register(MakeNpc("harbor-keeper", 5, 4));

        manager.Npcs.Should().HaveCount(1);
        manager.Get("harbor-keeper").Should().NotBeNull();
    }

    [Fact]
    public void Register_duplicate_id_throws()
    {
        var manager = new NpcManager();
        manager.Register(MakeNpc("harbor-keeper", 5, 4));

        Action act = () => manager.Register(MakeNpc("harbor-keeper", 6, 4));
        act.Should().Throw<InvalidOperationException>();
    }

    [Fact]
    public void Get_unknown_returns_null()
    {
        var manager = new NpcManager();
        manager.Get("unknown").Should().BeNull();
    }

    [Fact]
    public void Get_empty_or_null_returns_null()
    {
        var manager = new NpcManager();
        manager.Get(string.Empty).Should().BeNull();
        manager.Get(null!).Should().BeNull();
    }

    [Fact]
    public void GetInRange_returns_npcs_in_chebyshev_radius()
    {
        var manager = new NpcManager();
        manager.Register(MakeNpc("a", 5, 5));
        manager.Register(MakeNpc("b", 6, 5));
        manager.Register(MakeNpc("c", 10, 10));

        IReadOnlyList<NpcInstance> nearby = manager.GetInRange(new Position(5, 5), 1);

        nearby.Should().HaveCount(2);
        nearby.Select(n => n.Id).Should().BeEquivalentTo(new[] { "a", "b" });
    }

    [Fact]
    public void GetInRange_empty_when_nothing_nearby()
    {
        var manager = new NpcManager();
        manager.Register(MakeNpc("a", 5, 5));

        manager.GetInRange(new Position(20, 20), 1).Should().BeEmpty();
    }
}
