using FluentAssertions;
using ProjectRook.Game;
using Xunit;

namespace ProjectRook.UnitTests;

public class CreatureDefinitionLoaderTests
{
    [Fact]
    public void Load_ValidFile_ReturnsDefinition()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "test-creature",
            "name": "Test Creature",
            "level": 2,
            "maxHealth": 50,
            "attack": 12,
            "defense": 5,
            "attackRange": 1,
            "attackCooldownMs": 800,
            "moveCooldownMs": 300,
            "detectRange": 5,
            "chaseRange": 10,
            "experienceReward": 25,
            "respawnMs": 3000
        }
        """);

        try
        {
            var loader = new CreatureDefinitionLoader();
            CreatureDefinition def = loader.Load(tempFile);

            def.Id.Should().Be("test-creature");
            def.Name.Should().Be("Test Creature");
            def.Level.Should().Be(2);
            def.MaxHealth.Should().Be(50);
            def.Attack.Should().Be(12);
            def.Defense.Should().Be(5);
            def.AttackRange.Should().Be(1);
            def.AttackCooldown.Should().Be(TimeSpan.FromMilliseconds(800));
            def.MoveCooldown.Should().Be(TimeSpan.FromMilliseconds(300));
            def.ExperienceReward.Should().Be(25);
            def.RespawnDelay.Should().Be(TimeSpan.FromMilliseconds(3000));
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_NonexistentFile_Throws()
    {
        var loader = new CreatureDefinitionLoader();
        Action act = () => loader.Load("/nonexistent/path.json");
        act.Should().Throw<FileNotFoundException>();
    }

    [Fact]
    public void Load_EmptyId_Throws()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "",
            "name": "Test",
            "level": 1,
            "maxHealth": 30,
            "attack": 8,
            "defense": 3,
            "attackRange": 1,
            "attackCooldownMs": 1000,
            "moveCooldownMs": 500,
            "detectRange": 4,
            "chaseRange": 8,
            "experienceReward": 15,
            "respawnMs": 5000
        }
        """);

        try
        {
            var loader = new CreatureDefinitionLoader();
            Action act = () => loader.Load(tempFile);
            act.Should().Throw<InvalidDataException>();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_NonPositiveMaxHealth_Throws()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "bad",
            "name": "Bad",
            "level": 1,
            "maxHealth": 0,
            "attack": 8,
            "defense": 3,
            "attackRange": 1,
            "attackCooldownMs": 1000,
            "moveCooldownMs": 500,
            "detectRange": 4,
            "chaseRange": 8,
            "experienceReward": 15,
            "respawnMs": 5000
        }
        """);

        try
        {
            var loader = new CreatureDefinitionLoader();
            Action act = () => loader.Load(tempFile);
            act.Should().Throw<InvalidDataException>();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void LoadAll_LoadsAllJsonFilesInDirectory()
    {
        string tempDir = Path.Combine(Path.GetTempPath(), "creature-tests-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);
        File.WriteAllText(Path.Combine(tempDir, "a.json"), """
        {
            "id": "creature-a",
            "name": "A",
            "level": 1,
            "maxHealth": 30,
            "attack": 8,
            "defense": 3,
            "attackRange": 1,
            "attackCooldownMs": 1000,
            "moveCooldownMs": 500,
            "detectRange": 4,
            "chaseRange": 8,
            "experienceReward": 15,
            "respawnMs": 5000
        }
        """);
        File.WriteAllText(Path.Combine(tempDir, "b.json"), """
        {
            "id": "creature-b",
            "name": "B",
            "level": 2,
            "maxHealth": 50,
            "attack": 12,
            "defense": 5,
            "attackRange": 1,
            "attackCooldownMs": 800,
            "moveCooldownMs": 300,
            "detectRange": 5,
            "chaseRange": 10,
            "experienceReward": 25,
            "respawnMs": 3000
        }
        """);

        try
        {
            var loader = new CreatureDefinitionLoader();
            Dictionary<string, CreatureDefinition> defs = loader.LoadAll(tempDir);

            defs.Should().HaveCount(2);
            defs.Should().ContainKey("creature-a");
            defs.Should().ContainKey("creature-b");
        }
        finally
        {
            Directory.Delete(tempDir, recursive: true);
        }
    }
}
