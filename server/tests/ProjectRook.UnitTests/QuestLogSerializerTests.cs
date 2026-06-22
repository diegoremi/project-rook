using FluentAssertions;
using ProjectRook.Game;
using ProjectRook.Game.Quests;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class QuestLogSerializerTests
{
    private static IReadOnlyDictionary<string, QuestDefinition> BuildDefinitions()
    {
        return new Dictionary<string, QuestDefinition>
        {
            ["q1"] = new QuestDefinition(
                "q1", "Q1", "Do the thing", "npc", "npc",
                new List<QuestObjectiveDefinition>
                {
                    new("obj1", "Gather 5 shells", QuestObjectiveType.CollectItem, "beetle-shell", 5),
                },
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>()),
        };
    }

    [Fact]
    public void Serialize_then_Deserialize_round_trips_progress()
    {
        var log = new QuestLog();
        var definitions = BuildDefinitions();
        QuestProgress progress = log.GetOrCreate("q1", definitions["q1"]);
        progress.State = QuestState.InProgress;
        progress.Objectives[0].CurrentQuantity = 2;
        progress.Objectives[0].Completed = false;
        progress.StartedAt = new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);

        string json = QuestLogSerializer.Serialize(log);
        QuestLog roundTripped = QuestLogSerializer.Deserialize(json, definitions);

        QuestProgress? restored = roundTripped.Get("q1");
        restored.Should().NotBeNull();
        restored!.State.Should().Be(QuestState.InProgress);
        restored.Objectives[0].CurrentQuantity.Should().Be(2);
        restored.StartedAt.Should().Be(new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero));
    }

    [Fact]
    public void Deserialize_returns_empty_log_on_corrupted_json()
    {
        QuestLog log = QuestLogSerializer.Deserialize("not json {", BuildDefinitions());
        log.All.Should().BeEmpty();
    }

    [Fact]
    public void Deserialize_skips_unknown_quest_ids()
    {
        string json = "{\"quests\":[{\"questId\":\"missing\",\"state\":\"InProgress\",\"objectives\":[]}]}";
        QuestLog log = QuestLogSerializer.Deserialize(json, BuildDefinitions());
        log.All.Should().BeEmpty();
    }
}
