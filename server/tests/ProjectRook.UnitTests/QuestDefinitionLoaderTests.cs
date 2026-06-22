using FluentAssertions;
using ProjectRook.Game.Quests;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class QuestDefinitionLoaderTests
{
    [Fact]
    public void Load_parses_collect_objective_and_rewards()
    {
        var loader = new QuestDefinitionLoader();
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        {
          "id": "q1",
          "name": "Q1",
          "description": "Do the thing",
          "giverNpcId": "harbor-keeper",
          "objectives": [
            { "id": "obj1", "description": "Gather 5 shells", "type": "CollectItem", "itemId": "beetle-shell", "requiredQuantity": 5 }
          ],
          "rewards": [
            { "type": "Item", "itemId": "copper-coin", "quantity": 50 },
            { "type": "Experience", "amount": 100 }
          ]
        }
        """);

        try
        {
            QuestDefinition def = loader.Load(tempFile);

            def.Id.Should().Be("q1");
            def.Objectives.Should().HaveCount(1);
            def.Objectives[0].ItemId.Should().Be("beetle-shell");
            def.Objectives[0].RequiredQuantity.Should().Be(5);
            def.Rewards.Should().HaveCount(2);
            def.Rewards[0].Type.Should().Be(QuestRewardType.Item);
            def.Rewards[0].Quantity.Should().Be(50);
            def.Rewards[1].Type.Should().Be(QuestRewardType.Experience);
            def.Rewards[1].Quantity.Should().Be(100);
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_throws_when_objectives_missing()
    {
        var loader = new QuestDefinitionLoader();
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        { "id": "q1", "name": "Q1", "giverNpcId": "npc" }
        """);

        try
        {
            Action act = () => loader.Load(tempFile);
            act.Should().Throw<InvalidDataException>();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_throws_when_id_empty()
    {
        var loader = new QuestDefinitionLoader();
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        { "id": "", "name": "Q1", "giverNpcId": "npc", "objectives": [{ "id": "o", "itemId": "x", "requiredQuantity": 1 }] }
        """);

        try
        {
            Action act = () => loader.Load(tempFile);
            act.Should().Throw<InvalidDataException>();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }

    [Fact]
    public void Load_throws_when_objective_itemId_empty()
    {
        var loader = new QuestDefinitionLoader();
        string tempFile = Path.GetTempFileName();
        File.WriteAllText(tempFile, """
        { "id": "q1", "name": "Q1", "giverNpcId": "npc", "objectives": [{ "id": "o", "itemId": "", "requiredQuantity": 1 }] }
        """);

        try
        {
            Action act = () => loader.Load(tempFile);
            act.Should().Throw<InvalidDataException>();
        }
        finally
        {
            File.Delete(tempFile);
        }
    }
}
