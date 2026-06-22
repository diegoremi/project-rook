using FluentAssertions;
using ProjectRook.Game;
using Xunit;

namespace ProjectRook.UnitTests;

public class SpawnLoaderTests
{
    [Fact]
    public void Load_ValidFile_ReturnsEntries()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "spawns": [
                { "creatureId": "cave-beetle", "x": 5, "y": 5 },
                { "creatureId": "cave-beetle", "x": 14, "y": 10 }
            ]
        }
        """);

        try
        {
            var loader = new SpawnLoader();
            IReadOnlyList<SpawnEntry> entries = loader.Load(tempFile);

            entries.Should().HaveCount(2);
            entries[0].CreatureId.Should().Be("cave-beetle");
            entries[0].X.Should().Be(5);
            entries[0].Y.Should().Be(5);
            entries[1].X.Should().Be(14);
            entries[1].Y.Should().Be(10);
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_NonexistentFile_Throws()
    {
        var loader = new SpawnLoader();
        Action act = () => loader.Load("/nonexistent/spawns.json");
        act.Should().Throw<FileNotFoundException>();
    }

    [Fact]
    public void Load_EmptyCreatureId_Throws()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "spawns": [
                { "creatureId": "", "x": 5, "y": 5 }
            ]
        }
        """);

        try
        {
            var loader = new SpawnLoader();
            Action act = () => loader.Load(tempFile);
            act.Should().Throw<InvalidDataException>();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_NegativeCoordinates_Throws()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "spawns": [
                { "creatureId": "cave-beetle", "x": -1, "y": 5 }
            ]
        }
        """);

        try
        {
            var loader = new SpawnLoader();
            Action act = () => loader.Load(tempFile);
            act.Should().Throw<InvalidDataException>();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void LoadAll_aggregates_entries_across_files()
    {
        string tempDir = Path.Combine(Path.GetTempPath(), "rook-spawns-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);
        try
        {
            File.WriteAllText(Path.Combine(tempDir, "area-a.json"),
                """{ "spawns": [ { "creatureId": "cave-beetle", "x": 1, "y": 1 } ] }""");
            File.WriteAllText(Path.Combine(tempDir, "area-b.json"),
                """{ "spawns": [ { "creatureId": "wild-boar", "x": 2, "y": 2 } ] }""");

            var loader = new SpawnLoader();
            IReadOnlyList<SpawnEntry> entries = loader.LoadAll(tempDir);

            entries.Should().HaveCount(2);
            entries.Should().ContainSingle(e => e.CreatureId == "cave-beetle" && e.X == 1 && e.Y == 1);
            entries.Should().ContainSingle(e => e.CreatureId == "wild-boar" && e.X == 2 && e.Y == 2);
        }
        finally
        {
            Directory.Delete(tempDir, true);
        }
    }

    [Fact]
    public void LoadAll_missing_directory_throws()
    {
        var loader = new SpawnLoader();
        Action act = () => loader.LoadAll("/nonexistent/spawns-dir");
        act.Should().Throw<DirectoryNotFoundException>();
    }
}
