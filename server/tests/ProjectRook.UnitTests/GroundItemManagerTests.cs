using FluentAssertions;
using ProjectRook.Domain;
using ProjectRook.Game.World;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class GroundItemManagerTests
{
    private static readonly DateTimeOffset FixedNow = new(2026, 6, 18, 0, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Create_stores_item_with_unique_id()
    {
        var manager = new GroundItemManager();
        Position pos = new(5, 5);

        GroundItem item = manager.Create("copper-coin", 10, pos, "player-1", FixedNow);

        item.Id.Should().NotBeNullOrEmpty();
        item.ItemId.Should().Be("copper-coin");
        item.Quantity.Should().Be(10);
        item.Position.Should().Be(pos);
        item.OwnerPlayerId.Should().Be("player-1");
        item.CreatedAtUtc.Should().Be(FixedNow);
        manager.Count.Should().Be(1);
    }

    [Fact]
    public void Get_returns_item_by_id()
    {
        var manager = new GroundItemManager();
        GroundItem created = manager.Create("beetle-shell", 3, new Position(1, 2), "p1", FixedNow);

        GroundItem? fetched = manager.Get(created.Id);

        fetched.Should().NotBeNull();
        fetched!.Id.Should().Be(created.Id);
    }

    [Fact]
    public void Get_returns_null_for_unknown_id()
    {
        var manager = new GroundItemManager();
        manager.Get("nope").Should().BeNull();
    }

    [Fact]
    public void Remove_returns_true_when_item_existed()
    {
        var manager = new GroundItemManager();
        GroundItem item = manager.Create("beetle-shell", 1, new Position(0, 0), "p1", FixedNow);

        bool removed = manager.Remove(item.Id);

        removed.Should().BeTrue();
        manager.Count.Should().Be(0);
    }

    [Fact]
    public void Remove_returns_false_for_unknown_id()
    {
        var manager = new GroundItemManager();
        manager.Remove("missing").Should().BeFalse();
    }

    [Fact]
    public void GetInRange_filters_by_chebyshev_distance()
    {
        var manager = new GroundItemManager();
        manager.Create("a", 1, new Position(0, 0), "p1", FixedNow);
        manager.Create("b", 1, new Position(2, 0), "p1", FixedNow);
        manager.Create("c", 1, new Position(5, 5), "p1", FixedNow);

        IReadOnlyList<GroundItem> close = manager.GetInRange(new Position(0, 0), 2);

        close.Should().HaveCount(2);
        close.Select(i => i.ItemId).Should().BeEquivalentTo(new[] { "a", "b" });
    }

    [Fact]
    public void CleanupExpired_removes_only_items_older_than_ttl()
    {
        var manager = new GroundItemManager();
        GroundItem young = manager.Create("young", 1, new Position(0, 0), "p1", FixedNow);
        GroundItem old = manager.Create("old", 1, new Position(0, 0), "p1", FixedNow.AddMinutes(-31));

        IReadOnlyList<GroundItem> expired = manager.CleanupExpired(
            FixedNow, TimeSpan.FromMinutes(GroundItemManager.DefaultTtlMinutes));

        expired.Select(i => i.Id).Should().ContainSingle().Which.Should().Be(old.Id);
        manager.Get(young.Id).Should().NotBeNull();
        manager.Get(old.Id).Should().BeNull();
    }

    [Fact]
    public void Snapshot_returns_all_items()
    {
        var manager = new GroundItemManager();
        manager.Create("a", 1, new Position(0, 0), "p1", FixedNow);
        manager.Create("b", 2, new Position(1, 1), "p1", FixedNow);
        manager.Create("c", 3, new Position(2, 2), "p1", FixedNow);

        IReadOnlyList<GroundItem> snapshot = manager.Snapshot();

        snapshot.Should().HaveCount(3);
    }

    [Fact]
    public void Create_rejects_blank_item_id()
    {
        var manager = new GroundItemManager();
        Action act = () => manager.Create("", 1, new Position(0, 0), "p1", FixedNow);
        act.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void Create_rejects_zero_quantity()
    {
        var manager = new GroundItemManager();
        Action act = () => manager.Create("x", 0, new Position(0, 0), "p1", FixedNow);
        act.Should().Throw<ArgumentOutOfRangeException>();
    }

    [Fact]
    public void Create_rejects_blank_owner()
    {
        var manager = new GroundItemManager();
        Action act = () => manager.Create("x", 1, new Position(0, 0), "", FixedNow);
        act.Should().Throw<ArgumentException>();
    }
}
