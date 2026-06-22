using FluentAssertions;
using ProjectRook.Game.Npcs;
using Xunit;

namespace ProjectRook.UnitTests;

public class NpcDefinitionLoaderTests
{
    [Fact]
    public void Load_valid_file_returns_definition()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "harbor-keeper",
            "name": "Harbor Keeper",
            "color": "#5dade2",
            "greeting": "Welcome.",
            "keywords": {
                "help": "Try 'jobs'.",
                "jobs": "The cellars need cleaning.",
                "farewell": "Safe travels."
            },
            "shopId": null
        }
        """);

        try
        {
            var loader = new NpcDefinitionLoader();
            NpcDefinition def = loader.Load(tempFile);

            def.Id.Should().Be("harbor-keeper");
            def.Name.Should().Be("Harbor Keeper");
            def.Color.Should().Be("#5dade2");
            def.Greeting.Should().Be("Welcome.");
            def.Keywords.Should().ContainKey("help");
            def.Keywords.Should().ContainKey("jobs");
            def.Keywords.Should().ContainKey("farewell");
            def.Keywords["jobs"].Should().Be("The cellars need cleaning.");
            def.ShopId.Should().BeNull();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_keywords_are_normalized_to_lowercase()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "npc",
            "name": "Npc",
            "greeting": "Hi.",
            "keywords": {
                "HELP": "help text",
                "Jobs": "jobs text"
            }
        }
        """);

        try
        {
            var loader = new NpcDefinitionLoader();
            NpcDefinition def = loader.Load(tempFile);

            def.Keywords.Should().ContainKey("help");
            def.Keywords.Should().ContainKey("jobs");
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_defaults_color_when_missing()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "npc",
            "name": "Npc",
            "greeting": "Hi."
        }
        """);

        try
        {
            var loader = new NpcDefinitionLoader();
            NpcDefinition def = loader.Load(tempFile);

            def.Color.Should().NotBeNullOrEmpty();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_empty_id_throws()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "",
            "name": "Npc",
            "greeting": "Hi."
        }
        """);

        try
        {
            var loader = new NpcDefinitionLoader();
            Action act = () => loader.Load(tempFile);
            act.Should().Throw<InvalidDataException>();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_nonexistent_file_throws()
    {
        var loader = new NpcDefinitionLoader();
        Action act = () => loader.Load("/nonexistent/npc.json");
        act.Should().Throw<FileNotFoundException>();
    }

    [Fact]
    public void LoadAll_loads_all_files_in_directory()
    {
        string tempDir = Path.Combine(Path.GetTempPath(), "npc-tests-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);
        File.WriteAllText(Path.Combine(tempDir, "a.json"), """
        {
            "id": "npc-a",
            "name": "A",
            "greeting": "Hi A."
        }
        """);
        File.WriteAllText(Path.Combine(tempDir, "b.json"), """
        {
            "id": "npc-b",
            "name": "B",
            "greeting": "Hi B."
        }
        """);

        try
        {
            var loader = new NpcDefinitionLoader();
            Dictionary<string, NpcDefinition> defs = loader.LoadAll(tempDir);

            defs.Should().HaveCount(2);
            defs.Should().ContainKey("npc-a");
            defs.Should().ContainKey("npc-b");
        }
        finally
        {
            Directory.Delete(tempDir, recursive: true);
        }
    }
}

public class ShopDefinitionLoaderTests
{
    [Fact]
    public void Load_valid_file_returns_definition()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "shop",
            "sells": ["rusty-sword", "wooden-shield"]
        }
        """);

        try
        {
            var loader = new ShopDefinitionLoader();
            ShopDefinition def = loader.Load(tempFile);

            def.Id.Should().Be("shop");
            def.Sells.Should().BeEquivalentTo(new[] { "rusty-sword", "wooden-shield" });
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_empty_sells_returns_empty_list()
    {
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
            "id": "shop"
        }
        """);

        try
        {
            var loader = new ShopDefinitionLoader();
            ShopDefinition def = loader.Load(tempFile);

            def.Sells.Should().BeEmpty();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_nonexistent_file_throws()
    {
        var loader = new ShopDefinitionLoader();
        Action act = () => loader.Load("/nonexistent/shop.json");
        act.Should().Throw<FileNotFoundException>();
    }
}
