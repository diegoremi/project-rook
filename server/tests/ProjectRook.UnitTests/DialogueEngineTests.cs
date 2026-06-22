using FluentAssertions;
using ProjectRook.Domain;
using ProjectRook.Game;
using ProjectRook.Game.Npcs;
using ProjectRook.Game.Quests;
using Xunit;

namespace ProjectRook.UnitTests;

public class DialogueEngineTests
{
    private static NpcInstance CreateNpc(string id = "test-npc")
    {
        var def = new NpcDefinition(
            id,
            "Test NPC",
            "#cccccc",
            "Greetings, traveler.",
            new Dictionary<string, string>
            {
                ["help"] = "Try 'jobs' or 'farewell'.",
                ["jobs"] = "There is work in the cellars.",
                ["farewell"] = "Safe travels.",
            },
            ShopId: null);
        return new NpcInstance(id, def, new Position(0, 0));
    }

    [Fact]
    public void Greet_returns_npc_greeting()
    {
        var engine = new DialogueEngine();
        NpcInstance npc = CreateNpc();

        DialogueResponse response = engine.Greet(npc);

        response.Text.Should().Be("Greetings, traveler.");
        response.NpcName.Should().Be("Test NPC");
    }

    [Fact]
    public void Say_with_known_keyword_returns_response()
    {
        var engine = new DialogueEngine();
        NpcInstance npc = CreateNpc();

        DialogueResponse response = engine.Say(npc, "jobs");

        response.Text.Should().Be("There is work in the cellars.");
        response.Action.Should().Be(DialogueAction.None);
    }

    [Fact]
    public void Say_with_unknown_keyword_returns_fallback()
    {
        var engine = new DialogueEngine();
        NpcInstance npc = CreateNpc();

        DialogueResponse response = engine.Say(npc, "moon");

        response.Text.Should().Contain("I don't understand");
    }

    [Fact]
    public void Say_is_case_insensitive()
    {
        var engine = new DialogueEngine();
        NpcInstance npc = CreateNpc();

        DialogueResponse response = engine.Say(npc, "JOBS");

        response.Text.Should().Be("There is work in the cellars.");
    }

    [Fact]
    public void Say_strips_trailing_words()
    {
        var engine = new DialogueEngine();
        NpcInstance npc = CreateNpc();

        DialogueResponse response = engine.Say(npc, "help please");

        response.Text.Should().Be("Try 'jobs' or 'farewell'.");
    }

    [Fact]
    public void Say_with_empty_keyword_returns_hint()
    {
        var engine = new DialogueEngine();
        NpcInstance npc = CreateNpc();

        DialogueResponse response = engine.Say(npc, "   ");

        response.Text.Should().Contain("Say something");
    }

    [Fact]
    public void Say_with_open_shop_action_returns_shop_action()
    {
        var def = new NpcDefinition(
            "merchant",
            "Merchant",
            "#cccccc",
            "Hi.",
            new Dictionary<string, string>
            {
                ["shop"] = NpcDefinition.OpenShopAction,
            },
            ShopId: "merchant-shop");
        NpcInstance npc = new("merchant", def, new Position(0, 0));
        var engine = new DialogueEngine();

        DialogueResponse response = engine.Say(npc, "shop");

        response.Action.Should().Be(DialogueAction.OpenShop);
    }

    [Fact]
    public void Say_with_heal_action_returns_heal_action()
    {
        var def = new NpcDefinition(
            "healer",
            "Healer",
            "#cccccc",
            "Hi.",
            new Dictionary<string, string>
            {
                ["heal"] = NpcDefinition.HealAction,
            },
            ShopId: null);
        NpcInstance npc = new("healer", def, new Position(0, 0));
        var engine = new DialogueEngine();

        DialogueResponse response = engine.Say(npc, "heal");

        response.Action.Should().Be(DialogueAction.Heal);
    }

    [Fact]
    public void NormalizeKeyword_trims_and_lowercases()
    {
        DialogueEngine.NormalizeKeyword("  Hi  ").Should().Be("hi");
        DialogueEngine.NormalizeKeyword("HELP ME").Should().Be("help");
        DialogueEngine.NormalizeKeyword("").Should().Be(string.Empty);
    }

    [Fact]
    public void Say_accept_returns_AcceptQuest_for_NotStarted_quest()
    {
        NpcInstance npc = CreateNpc();
        var engine = new DialogueEngine();

        var notStarted = new QuestProgressUpdate
        {
            Progress = new QuestProgress
            {
                QuestId = "cellar-infestation",
                State = QuestState.NotStarted,
                Objectives = new List<QuestObjectiveProgress>
                {
                    new() { ObjectiveId = "collect-shells", CurrentQuantity = 0, Completed = false },
                },
            },
            TurnedIn = false,
            AppliedRewards = Array.Empty<QuestRewardDefinition>(),
            AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
        };

        DialogueResponse response = engine.Say(npc, "accept", new List<QuestProgressUpdate> { notStarted });

        response.Action.Should().Be(DialogueAction.AcceptQuest);
        response.QuestId.Should().Be("cellar-infestation");
    }

    [Fact]
    public void Say_deliver_returns_TurnInQuest_for_ReadyToTurnIn_quest()
    {
        NpcInstance npc = CreateNpc();
        var engine = new DialogueEngine();

        var ready = new QuestProgressUpdate
        {
            Progress = new QuestProgress
            {
                QuestId = "cellar-infestation",
                State = QuestState.ReadyToTurnIn,
                Objectives = new List<QuestObjectiveProgress>
                {
                    new() { ObjectiveId = "collect-shells", CurrentQuantity = 5, Completed = true },
                },
            },
            TurnedIn = false,
            AppliedRewards = Array.Empty<QuestRewardDefinition>(),
            AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
        };

        DialogueResponse response = engine.Say(npc, "deliver", new List<QuestProgressUpdate> { ready });

        response.Action.Should().Be(DialogueAction.TurnInQuest);
        response.QuestId.Should().Be("cellar-infestation");
    }

    [Fact]
    public void Say_progress_reports_in_progress_count()
    {
        NpcInstance npc = CreateNpc();
        var engine = new DialogueEngine();

        var inProgress = new QuestProgressUpdate
        {
            Progress = new QuestProgress
            {
                QuestId = "cellar-infestation",
                State = QuestState.InProgress,
                Objectives = new List<QuestObjectiveProgress>
                {
                    new() { ObjectiveId = "collect-shells", CurrentQuantity = 2, Completed = false },
                },
            },
            TurnedIn = false,
            AppliedRewards = Array.Empty<QuestRewardDefinition>(),
            AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
        };

        DialogueResponse response = engine.Say(npc, "progress", new List<QuestProgressUpdate> { inProgress });

        response.Text.Should().Contain("2");
    }

    [Fact]
    public void Say_quests_lists_only_quests_given_by_this_npc()
    {
        DialogueEngine engine = new();
        engine.QuestDefinitions = new Dictionary<string, QuestDefinition>
        {
            ["a-quest"] = new QuestDefinition(
                "a-quest", "A Quest", "A", "test-npc", "test-npc",
                new List<QuestObjectiveDefinition>(),
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>()),
            ["other-quest"] = new QuestDefinition(
                "other-quest", "Other Quest", "O", "another-npc", "another-npc",
                new List<QuestObjectiveDefinition>(),
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>()),
        };

        NpcInstance npc = CreateNpc();
        DialogueResponse response = engine.Say(npc, "quests", new List<QuestProgressUpdate>());

        response.Text.Should().Contain("A Quest");
        response.Text.Should().Contain("a-quest");
        response.Text.Should().NotContain("Other Quest");
    }

    [Fact]
    public void Say_quests_omits_quests_already_in_log()
    {
        DialogueEngine engine = new();
        engine.QuestDefinitions = new Dictionary<string, QuestDefinition>
        {
            ["a-quest"] = new QuestDefinition(
                "a-quest", "A Quest", "A", "test-npc", "test-npc",
                new List<QuestObjectiveDefinition>(),
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>()),
        };

        NpcInstance npc = CreateNpc();
        QuestProgressUpdate inProgress = new()
        {
            Progress = new QuestProgress
            {
                QuestId = "a-quest",
                State = QuestState.InProgress,
                Objectives = new List<QuestObjectiveProgress>(),
            },
            TurnedIn = false,
            AppliedRewards = Array.Empty<QuestRewardDefinition>(),
            AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
        };

        DialogueResponse response = engine.Say(npc, "quests", new List<QuestProgressUpdate> { inProgress });

        response.Text.Should().Contain("I have nothing for you");
    }

    [Fact]
    public void Say_accept_with_quest_id_targets_that_quest()
    {
        DialogueEngine engine = new();
        engine.QuestDefinitions = new Dictionary<string, QuestDefinition>
        {
            ["cellar-infestation"] = new QuestDefinition(
                "cellar-infestation", "Cellar Infestation", "Clear the cellars.",
                "test-npc", "test-npc",
                new List<QuestObjectiveDefinition>(),
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>()),
            ["rat-catcher"] = new QuestDefinition(
                "rat-catcher", "Rat Catcher", "Rats!",
                "test-npc", "test-npc",
                new List<QuestObjectiveDefinition>(),
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>()),
        };

        NpcInstance npc = CreateNpc();
        var context = new List<QuestProgressUpdate>
        {
            new()
            {
                Progress = new QuestProgress
                {
                    QuestId = "cellar-infestation",
                    State = QuestState.NotStarted,
                    Objectives = new List<QuestObjectiveProgress>(),
                },
                TurnedIn = false,
                AppliedRewards = Array.Empty<QuestRewardDefinition>(),
                AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
            },
            new()
            {
                Progress = new QuestProgress
                {
                    QuestId = "rat-catcher",
                    State = QuestState.NotStarted,
                    Objectives = new List<QuestObjectiveProgress>(),
                },
                TurnedIn = false,
                AppliedRewards = Array.Empty<QuestRewardDefinition>(),
                AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
            },
        };

        DialogueResponse response = engine.Say(npc, "accept rat-catcher", context);

        response.Action.Should().Be(DialogueAction.AcceptQuest);
        response.QuestId.Should().Be("rat-catcher");
    }

    [Fact]
    public void Say_accept_with_unknown_quest_id_returns_rejection()
    {
        DialogueEngine engine = new();
        engine.QuestDefinitions = new Dictionary<string, QuestDefinition>();

        NpcInstance npc = CreateNpc();
        DialogueResponse response = engine.Say(npc, "accept not-a-quest", new List<QuestProgressUpdate>());

        response.Action.Should().Be(DialogueAction.None);
        response.Text.Should().Contain("not-a-quest");
    }

    [Fact]
    public void Say_accept_with_quest_id_from_another_npc_is_rejected()
    {
        DialogueEngine engine = new();
        engine.QuestDefinitions = new Dictionary<string, QuestDefinition>
        {
            ["other-quest"] = new QuestDefinition(
                "other-quest", "Other Quest", "O",
                "another-npc", "another-npc",
                new List<QuestObjectiveDefinition>(),
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>()),
        };

        NpcInstance npc = CreateNpc();
        var context = new List<QuestProgressUpdate>
        {
            new()
            {
                Progress = new QuestProgress
                {
                    QuestId = "other-quest",
                    State = QuestState.NotStarted,
                    Objectives = new List<QuestObjectiveProgress>(),
                },
                TurnedIn = false,
                AppliedRewards = Array.Empty<QuestRewardDefinition>(),
                AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
            },
        };

        DialogueResponse response = engine.Say(npc, "accept other-quest", context);

        response.Action.Should().Be(DialogueAction.None);
        response.Text.Should().Contain("not my quest");
    }

    private sealed class FakeDoorState : IDoorStateProvider
    {
        private readonly HashSet<string> _unlocked = new(StringComparer.OrdinalIgnoreCase);
        public void Unlock(string doorId) => _unlocked.Add(doorId);
        public bool IsUnlocked(string doorId) => _unlocked.Contains(doorId);
    }

    [Fact]
    public void Say_accept_with_unmet_door_prerequisite_returns_locked_reason()
    {
        DialogueEngine engine = new();
        engine.QuestDefinitions = new Dictionary<string, QuestDefinition>
        {
            ["spider-web"] = new QuestDefinition(
                "spider-web", "Spider's Web", "Webs",
                "test-npc", "test-npc",
                new List<QuestObjectiveDefinition>(),
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>(),
                new List<QuestPrerequisiteDefinition>
                {
                    new(QuestPrerequisiteType.Door, "old-cellar-door", "The Old Cellars are sealed."),
                }),
        };

        NpcInstance npc = CreateNpc();
        var context = new List<QuestProgressUpdate>
        {
            new()
            {
                Progress = new QuestProgress
                {
                    QuestId = "spider-web",
                    State = QuestState.NotStarted,
                    Objectives = new List<QuestObjectiveProgress>(),
                },
                TurnedIn = false,
                AppliedRewards = Array.Empty<QuestRewardDefinition>(),
                AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
            },
        };

        DialogueResponse response = engine.Say(
            npc,
            "accept spider-web",
            context,
            new FakeDoorState(),
            new QuestLog());

        response.Action.Should().Be(DialogueAction.None, "locked quest must not be accepted");
        response.Text.Should().Contain("Old Cellars are sealed");
    }

    [Fact]
    public void Say_accept_with_met_door_prerequisite_proceeds()
    {
        DialogueEngine engine = new();
        engine.QuestDefinitions = new Dictionary<string, QuestDefinition>
        {
            ["spider-web"] = new QuestDefinition(
                "spider-web", "Spider's Web", "Webs",
                "test-npc", "test-npc",
                new List<QuestObjectiveDefinition>(),
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>(),
                new List<QuestPrerequisiteDefinition>
                {
                    new(QuestPrerequisiteType.Door, "old-cellar-door", "The Old Cellars are sealed."),
                }),
        };

        NpcInstance npc = CreateNpc();
        var context = new List<QuestProgressUpdate>
        {
            new()
            {
                Progress = new QuestProgress
                {
                    QuestId = "spider-web",
                    State = QuestState.NotStarted,
                    Objectives = new List<QuestObjectiveProgress>(),
                },
                TurnedIn = false,
                AppliedRewards = Array.Empty<QuestRewardDefinition>(),
                AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
            },
        };

        var doors = new FakeDoorState();
        doors.Unlock("old-cellar-door");

        DialogueResponse response = engine.Say(
            npc,
            "accept spider-web",
            context,
            doors,
            new QuestLog());

        response.Action.Should().Be(DialogueAction.AcceptQuest);
        response.QuestId.Should().Be("spider-web");
    }

    [Fact]
    public void Say_deliver_prefers_ready_quest_over_not_started_quest()
    {
        // Regression test: when the player has cellar-infestation ready to
        // turn in and the NPC also offers boar-trouble (not started), saying
        // 'deliver' must pick the ready quest, not the not-started one.
        // Without state-priority filtering, FirstOrDefault would return
        // the first quest in the catalog list regardless of state.
        DialogueEngine engine = new();
        engine.QuestDefinitions = new Dictionary<string, QuestDefinition>
        {
            ["cellar-infestation"] = new QuestDefinition(
                "cellar-infestation", "Cellar Infestation", "Bug",
                "test-npc", "test-npc",
                new List<QuestObjectiveDefinition>(),
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>()),
            ["boar-trouble"] = new QuestDefinition(
                "boar-trouble", "Boar Trouble", "Boars",
                "test-npc", "test-npc",
                new List<QuestObjectiveDefinition>(),
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>()),
        };

        NpcInstance npc = CreateNpc();
        var context = new List<QuestProgressUpdate>
        {
            new()
            {
                Progress = new QuestProgress
                {
                    QuestId = "boar-trouble",
                    State = QuestState.NotStarted,
                    Objectives = new List<QuestObjectiveProgress>(),
                },
                TurnedIn = false,
                AppliedRewards = Array.Empty<QuestRewardDefinition>(),
                AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
            },
            new()
            {
                Progress = new QuestProgress
                {
                    QuestId = "cellar-infestation",
                    State = QuestState.ReadyToTurnIn,
                    Objectives = new List<QuestObjectiveProgress>(),
                },
                TurnedIn = false,
                AppliedRewards = Array.Empty<QuestRewardDefinition>(),
                AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
            },
        };

        DialogueResponse response = engine.Say(npc, "deliver", context);

        response.Action.Should().Be(DialogueAction.TurnInQuest);
        response.QuestId.Should().Be("cellar-infestation");
    }

    [Fact]
    public void Say_accept_prefers_not_started_quest_over_ready_quest()
    {
        // Mirror of the deliver test: when typing 'accept' with both a
        // NotStarted and a ReadyToTurnIn quest on the table, the engine
        // must offer the new quest, not prompt for a turn-in.
        DialogueEngine engine = new();
        engine.QuestDefinitions = new Dictionary<string, QuestDefinition>
        {
            ["cellar-infestation"] = new QuestDefinition(
                "cellar-infestation", "Cellar Infestation", "Bug",
                "test-npc", "test-npc",
                new List<QuestObjectiveDefinition>(),
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>()),
            ["boar-trouble"] = new QuestDefinition(
                "boar-trouble", "Boar Trouble", "Boars",
                "test-npc", "test-npc",
                new List<QuestObjectiveDefinition>(),
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>()),
        };

        NpcInstance npc = CreateNpc();
        var context = new List<QuestProgressUpdate>
        {
            new()
            {
                Progress = new QuestProgress
                {
                    QuestId = "cellar-infestation",
                    State = QuestState.ReadyToTurnIn,
                    Objectives = new List<QuestObjectiveProgress>(),
                },
                TurnedIn = false,
                AppliedRewards = Array.Empty<QuestRewardDefinition>(),
                AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
            },
            new()
            {
                Progress = new QuestProgress
                {
                    QuestId = "boar-trouble",
                    State = QuestState.NotStarted,
                    Objectives = new List<QuestObjectiveProgress>(),
                },
                TurnedIn = false,
                AppliedRewards = Array.Empty<QuestRewardDefinition>(),
                AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
            },
        };

        DialogueResponse response = engine.Say(npc, "accept", context);

        response.Action.Should().Be(DialogueAction.AcceptQuest);
        response.QuestId.Should().Be("boar-trouble");
    }

    [Fact]
    public void Say_progress_prefers_in_progress_quest_over_not_started_quest()
    {
        DialogueEngine engine = new();
        engine.QuestDefinitions = new Dictionary<string, QuestDefinition>
        {
            ["boar-trouble"] = new QuestDefinition(
                "boar-trouble", "Boar Trouble", "Boars",
                "test-npc", "test-npc",
                new List<QuestObjectiveDefinition>(),
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>()),
            ["cellar-infestation"] = new QuestDefinition(
                "cellar-infestation", "Cellar Infestation", "Bug",
                "test-npc", "test-npc",
                new List<QuestObjectiveDefinition>
                {
                    new("collect-shells", "Collect beetle shells",
                        QuestObjectiveType.CollectItem, "beetle-shell", 5),
                },
                new List<QuestRewardDefinition>(),
                new List<QuestUnlockDefinition>()),
        };

        NpcInstance npc = CreateNpc();
        var context = new List<QuestProgressUpdate>
        {
            new()
            {
                Progress = new QuestProgress
                {
                    QuestId = "boar-trouble",
                    State = QuestState.NotStarted,
                    Objectives = new List<QuestObjectiveProgress>(),
                },
                TurnedIn = false,
                AppliedRewards = Array.Empty<QuestRewardDefinition>(),
                AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
            },
            new()
            {
                Progress = new QuestProgress
                {
                    QuestId = "cellar-infestation",
                    State = QuestState.InProgress,
                    Objectives = new List<QuestObjectiveProgress>
                    {
                        new() { ObjectiveId = "collect-shells", CurrentQuantity = 2, Completed = false },
                    },
                },
                TurnedIn = false,
                AppliedRewards = Array.Empty<QuestRewardDefinition>(),
                AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
            },
        };

        DialogueResponse response = engine.Say(npc, "progress", context);

        response.Action.Should().Be(DialogueAction.None);
        response.Text.Should().Contain("2",
            "progress must report on the in-progress quest, not the unstarted one");
    }
}
