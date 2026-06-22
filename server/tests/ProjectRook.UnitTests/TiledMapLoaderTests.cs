using FluentAssertions;
using ProjectRook.Api.MapLoading;
using ProjectRook.Domain;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class TiledMapLoaderTests
{
    private static string FindMapPath()
    {
        DirectoryInfo? dir = new(AppContext.BaseDirectory);
        while (dir is not null)
        {
            string candidate = Path.Combine(dir.FullName, "content", "maps", "harbor-village.json");
            if (File.Exists(candidate))
            {
                return candidate;
            }
            dir = dir.Parent;
        }
        throw new FileNotFoundException("Could not locate harbor-village.json from test output directory.");
    }

    [Fact]
    public void Loaded_map_has_correct_dimensions()
    {
        TiledMap tiled = new TiledMapLoader().Load(FindMapPath());

        tiled.GameMap.Width.Should().Be(50);
        tiled.GameMap.Height.Should().Be(40);
    }

    [Fact]
    public void Spawn_position_is_in_harbor_village()
    {
        TiledMap tiled = new TiledMapLoader().Load(FindMapPath());

        Position spawn = tiled.GameMap.SpawnPosition;
        // Spawn sits inside the Harbor Village rectangle (cols 17-32, rows 1-16).
        spawn.X.Should().BeInRange(17, 32);
        spawn.Y.Should().BeInRange(1, 16);
    }

    [Fact]
    public void Border_tiles_are_solid()
    {
        TiledMap tiled = new TiledMapLoader().Load(FindMapPath());
        GameMap map = tiled.GameMap;

        map.IsSolid(0, 0).Should().BeTrue();
        map.IsSolid(49, 0).Should().BeTrue();
        map.IsSolid(0, 39).Should().BeTrue();
        map.IsSolid(49, 39).Should().BeTrue();
    }

    [Fact]
    public void Interior_walkable_tiles_are_not_solid()
    {
        TiledMap tiled = new TiledMapLoader().Load(FindMapPath());
        GameMap map = tiled.GameMap;

        // Inside the Harbor Village sanctuary.
        map.IsSolid(24, 8).Should().BeFalse();
        // Inside the Northwood rectangle.
        map.IsSolid(6, 4).Should().BeFalse();
        // Inside the Greenfields rectangle.
        map.IsSolid(20, 22).Should().BeFalse();
    }

    [Fact]
    public void Wall_tiles_inside_map_are_solid()
    {
        TiledMap tiled = new TiledMapLoader().Load(FindMapPath());
        GameMap map = tiled.GameMap;

        // The pillars inside the Sunken Ruins area are walls.
        map.IsSolid(40, 28).Should().BeTrue();
        map.IsSolid(43, 32).Should().BeTrue();
        // The wall between Abandoned Mine rooms.
        map.IsSolid(37, 4).Should().BeTrue();
    }

    [Fact]
    public void Doors_sit_on_1_tile_wide_corridors()
    {
        TiledMap tiled = new TiledMapLoader().Load(FindMapPath());
        GameMap map = tiled.GameMap;

        // The mine corridor is 1 row tall (row 5). Tiles above and below
        // the door must be walls so creatures can't walk around the door.
        Position mineDoor = new(33, 5);
        map.IsSolid(mineDoor.X, mineDoor.Y - 1).Should().BeTrue("mine-door above must be a wall");
        map.IsSolid(mineDoor.X, mineDoor.Y + 1).Should().BeTrue("mine-door below must be a wall");

        // The cellar and ruins corridors are a single tile. The two rooms
        // on either side of the corridor must not share any other walkable
        // boundary, otherwise creatures could bypass the door.
        // For the cellar door at (14, 25): the only walkable boundary
        // between Old Cellars (rows 26-38) and Greenfields (rows 19-25) at
        // cols 1-14/15-34 must be the corridor tile itself. So (13, 25)
        // (Greenfields side) and (15, 26) (Old Cellars side) must be walls.
        map.IsSolid(13, 25).Should().BeTrue("cellar corridor cannot be bypassed at (13,25)");
        map.IsSolid(15, 26).Should().BeTrue("cellar corridor cannot be bypassed at (15,26)");

        // For the ruins door at (35, 25): the bypass routes are (34, 26)
        // (Sunken Ruins side) and (36, 25) (Greenfields side), which must
        // be walls. (34, 25) itself is in Greenfields and is walkable.
        map.IsSolid(34, 26).Should().BeTrue("ruins corridor cannot be bypassed at (34,26)");
        map.IsSolid(36, 25).Should().BeTrue("ruins corridor cannot be bypassed at (36,25)");
    }

    [Fact]
    public void Loaded_map_contains_expected_npcs()
    {
        TiledMap tiled = new TiledMapLoader().Load(FindMapPath());

        tiled.Npcs.Should().HaveCount(10);
        tiled.Npcs.Should().Contain(p => p.NpcId == "harbor-keeper");
        tiled.Npcs.Should().Contain(p => p.NpcId == "equipment-merchant");
        tiled.Npcs.Should().Contain(p => p.NpcId == "quartermaster");
        tiled.Npcs.Should().Contain(p => p.NpcId == "banker");
        tiled.Npcs.Should().Contain(p => p.NpcId == "healer");
        tiled.Npcs.Should().Contain(p => p.NpcId == "herbalist");
        tiled.Npcs.Should().Contain(p => p.NpcId == "island-warden");
        tiled.Npcs.Should().Contain(p => p.NpcId == "hunter");
        tiled.Npcs.Should().Contain(p => p.NpcId == "foreman");
        tiled.Npcs.Should().Contain(p => p.NpcId == "sage");
    }

    [Fact]
    public void Seven_npcs_live_in_the_harbor_village_sanctuary()
    {
        TiledMap tiled = new TiledMapLoader().Load(FindMapPath());
        // Harbor Village is the rectangle (cols 17-32, rows 1-16).
        IEnumerable<NpcPlacement> sanctuary = tiled.Npcs
            .Where(p => p.Position.X is >= 17 and <= 32 && p.Position.Y is >= 1 and <= 16);

        sanctuary.Select(p => p.NpcId).Should().BeEquivalentTo(new[]
        {
            "harbor-keeper",
            "equipment-merchant",
            "quartermaster",
            "banker",
            "healer",
            "herbalist",
            "island-warden",
        });
    }

    [Fact]
    public void Three_field_npcs_live_outside_the_sanctuary()
    {
        TiledMap tiled = new TiledMapLoader().Load(FindMapPath());
        IEnumerable<NpcPlacement> field = tiled.Npcs
            .Where(p => p.Position.X < 17 || p.Position.X > 32 || p.Position.Y < 1 || p.Position.Y > 16);

        field.Select(p => p.NpcId).Should().BeEquivalentTo(new[]
        {
            "hunter",
            "foreman",
            "sage",
        });
    }

    [Fact]
    public void Loaded_map_contains_expected_doors()
    {
        TiledMap tiled = new TiledMapLoader().Load(FindMapPath());

        tiled.Doors.Should().HaveCount(3);
        tiled.Doors.Should().Contain(d => d.DoorId == "old-cellar-door");
        tiled.Doors.Should().Contain(d => d.DoorId == "mine-door");
        tiled.Doors.Should().Contain(d => d.DoorId == "ruins-door");
    }

    [Fact]
    public void Npcs_are_placed_on_walkable_tiles()
    {
        TiledMap tiled = new TiledMapLoader().Load(FindMapPath());
        GameMap map = tiled.GameMap;

        foreach (NpcPlacement placement in tiled.Npcs)
        {
            map.IsWalkable(placement.Position.X, placement.Position.Y)
                .Should().BeTrue($"NPC {placement.NpcId} at ({placement.Position.X}, {placement.Position.Y}) must be on a walkable tile");
        }
    }

    [Fact]
    public void Doors_are_placed_on_walkable_tiles()
    {
        TiledMap tiled = new TiledMapLoader().Load(FindMapPath());
        GameMap map = tiled.GameMap;

        foreach (DoorPlacement placement in tiled.Doors)
        {
            map.IsWalkable(placement.Position.X, placement.Position.Y)
                .Should().BeTrue($"Door {placement.DoorId} at ({placement.Position.X}, {placement.Position.Y}) must be on a walkable tile");
        }
    }
}
