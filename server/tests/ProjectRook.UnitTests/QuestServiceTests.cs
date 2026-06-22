using FluentAssertions;
using ProjectRook.Domain;
using ProjectRook.Game;
using ProjectRook.Game.Quests;
using Xunit;

namespace ProjectRook.UnitTests;

public sealed class QuestServiceTests
{
    private const string ShellItemId = "beetle-shell";
    private const string CoinItemId = "copper-coin";
    private const string FlaskItemId = "small-health-flask";

    private static readonly DateTimeOffset FixedNow = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);

    private static IReadOnlyDictionary<string, ItemDefinition> BuildItemDefinitions()
    {
        return new Dictionary<string, ItemDefinition>
        {
            ["worn-backpack"] = new ItemDefinition("worn-backpack", "Worn Backpack", "", ItemCategory.Container, 20, false, 1, 5, 1, EquipmentSlot.Backpack, 0, 0, 0, 20),
            [ShellItemId] = new ItemDefinition(ShellItemId, "Beetle Shell", "", ItemCategory.QuestItem, 2, true, 100, 0, 0, null, 0, 0, 0, 0),
            [CoinItemId] = new ItemDefinition(CoinItemId, "Copper Coin", "", ItemCategory.Coin, 1, true, 100, 1, 1, null, 0, 0, 0, 0),
            [FlaskItemId] = new ItemDefinition(FlaskItemId, "Small Health Flask", "", ItemCategory.Consumable, 5, true, 10, 10, 2, null, 0, 0, 0, 0),
        };
    }

    private static QuestDefinition BuildQuest()
    {
        return new QuestDefinition(
            "cellar-infestation",
            "Cellar Infestation",
            "Clear the cellars.",
            "harbor-keeper",
            "harbor-keeper",
            new List<QuestObjectiveDefinition>
            {
                new("collect-shells", "Collect beetle shells", QuestObjectiveType.CollectItem, ShellItemId, 5),
            },
            new List<QuestRewardDefinition>
            {
                new(QuestRewardType.Item, CoinItemId, 50),
                new(QuestRewardType.Item, FlaskItemId, 3),
                new(QuestRewardType.Experience, string.Empty, 50),
            },
            new List<QuestUnlockDefinition>
            {
                new(QuestUnlockType.Door, "old-cellar-door"),
            });
    }

    private static Inventory CreateInventory(IReadOnlyDictionary<string, ItemDefinition> items, params (string itemId, int qty)[] contents)
    {
        var inv = new Inventory(items);
        var backpack = new ItemStack("worn-backpack", 1);
        inv.EquipBackpack(backpack);
        foreach ((string itemId, int qty) in contents)
        {
            inv.PickUpItem(itemId, qty);
        }
        return inv;
    }

    private sealed class TestClock : IClock
    {
        public DateTimeOffset UtcNow { get; set; } = FixedNow;
    }

    [Fact]
    public void Accept_transitions_from_NotStarted_to_InProgress()
    {
        var service = new QuestService(new Dictionary<string, QuestDefinition> { ["q1"] = BuildQuest() });
        var log = new QuestLog();
        var clock = new TestClock();

        QuestProgressUpdate? update = service.Accept(log, "q1", clock);

        update.Should().NotBeNull();
        update!.Progress.State.Should().Be(QuestState.InProgress);
        update.Progress.StartedAt.Should().Be(FixedNow);
    }

    [Fact]
    public void Accept_returns_null_when_already_accepted()
    {
        var service = new QuestService(new Dictionary<string, QuestDefinition> { ["q1"] = BuildQuest() });
        var log = new QuestLog();
        var clock = new TestClock();
        service.Accept(log, "q1", clock);

        QuestProgressUpdate? second = service.Accept(log, "q1", clock);
        second.Should().BeNull();
    }

    [Fact]
    public void Accept_returns_null_for_unknown_quest()
    {
        var service = new QuestService(new Dictionary<string, QuestDefinition>());
        var log = new QuestLog();

        QuestProgressUpdate? update = service.Accept(log, "missing", new TestClock());
        update.Should().BeNull();
    }

    [Fact]
    public void UpdateProgressFromInventory_counts_owned_items()
    {
        var service = new QuestService(new Dictionary<string, QuestDefinition> { ["q1"] = BuildQuest() });
        var log = new QuestLog();
        service.Accept(log, "q1", new TestClock());

        var quantities = new Dictionary<string, int> { [ShellItemId] = 3 };
        QuestProgressUpdate? update = service.UpdateProgressFromInventory(log, "q1", quantities);

        update.Should().NotBeNull();
        QuestObjectiveProgress obj = update!.Progress.Objectives.Single();
        obj.CurrentQuantity.Should().Be(3);
        obj.Completed.Should().BeFalse();
    }

    [Fact]
    public void UpdateProgressFromInventory_marks_ReadyToTurnIn_when_requirement_met()
    {
        var service = new QuestService(new Dictionary<string, QuestDefinition> { ["q1"] = BuildQuest() });
        var log = new QuestLog();
        service.Accept(log, "q1", new TestClock());

        var quantities = new Dictionary<string, int> { [ShellItemId] = 5 };
        QuestProgressUpdate? update = service.UpdateProgressFromInventory(log, "q1", quantities);

        update.Should().NotBeNull();
        update!.Progress.State.Should().Be(QuestState.ReadyToTurnIn);
    }

    [Fact]
    public void UpdateProgressFromInventory_clamps_to_required_quantity()
    {
        var service = new QuestService(new Dictionary<string, QuestDefinition> { ["q1"] = BuildQuest() });
        var log = new QuestLog();
        service.Accept(log, "q1", new TestClock());

        var quantities = new Dictionary<string, int> { [ShellItemId] = 10 };
        QuestProgressUpdate? update = service.UpdateProgressFromInventory(log, "q1", quantities);

        update!.Progress.Objectives.Single().CurrentQuantity.Should().Be(5);
    }

    [Fact]
    public void TurnIn_consumes_requirement_and_grants_rewards()
    {
        IReadOnlyDictionary<string, ItemDefinition> items = BuildItemDefinitions();
        var service = new QuestService(new Dictionary<string, QuestDefinition> { ["q1"] = BuildQuest() });
        var log = new QuestLog();
        Inventory inv = CreateInventory(items, (ShellItemId, 5));

        service.Accept(log, "q1", new TestClock());
        var quantities = new Dictionary<string, int> { [ShellItemId] = 5 };
        service.UpdateProgressFromInventory(log, "q1", quantities);

        QuestProgressUpdate? update = service.TurnIn(log, "q1", new TestClock(), inv, items, out string? error);

        update.Should().NotBeNull();
        error.Should().BeNull();
        update!.Progress.State.Should().Be(QuestState.Completed);
        update.AppliedRewards.Should().HaveCount(3);
        update.AppliedUnlocks.Should().ContainSingle(u => u.DoorId == "old-cellar-door");

        inv.CountItemQuantity(ShellItemId).Should().Be(0, "turn-in should consume the requirement");
        inv.CountItemQuantity(CoinItemId).Should().Be(50);
        inv.CountItemQuantity(FlaskItemId).Should().Be(3);
    }

    [Fact]
    public void TurnIn_fails_when_not_ready()
    {
        IReadOnlyDictionary<string, ItemDefinition> items = BuildItemDefinitions();
        var service = new QuestService(new Dictionary<string, QuestDefinition> { ["q1"] = BuildQuest() });
        var log = new QuestLog();
        Inventory inv = CreateInventory(items, (ShellItemId, 2));

        service.Accept(log, "q1", new TestClock());
        var quantities = new Dictionary<string, int> { [ShellItemId] = 2 };
        service.UpdateProgressFromInventory(log, "q1", quantities);

        QuestProgressUpdate? update = service.TurnIn(log, "q1", new TestClock(), inv, items, out string? error);

        update.Should().BeNull();
        error.Should().NotBeNull();
    }

    [Fact]
    public void TurnIn_cannot_be_claimed_twice()
    {
        IReadOnlyDictionary<string, ItemDefinition> items = BuildItemDefinitions();
        var service = new QuestService(new Dictionary<string, QuestDefinition> { ["q1"] = BuildQuest() });
        var log = new QuestLog();
        Inventory inv = CreateInventory(items, (ShellItemId, 5));

        service.Accept(log, "q1", new TestClock());
        var quantities = new Dictionary<string, int> { [ShellItemId] = 5 };
        service.UpdateProgressFromInventory(log, "q1", quantities);

        service.TurnIn(log, "q1", new TestClock(), inv, items, out _);
        int coinsAfterFirst = inv.CountItemQuantity(CoinItemId);

        QuestProgressUpdate? second = service.TurnIn(log, "q1", new TestClock(), inv, items, out string? error);

        second.Should().BeNull();
        error.Should().Be(QuestError.AlreadyCompleted);
        inv.CountItemQuantity(CoinItemId).Should().Be(coinsAfterFirst, "second claim must not double rewards");
    }

    [Fact]
    public void TurnIn_fails_when_rewards_dont_fit()
    {
        IReadOnlyDictionary<string, ItemDefinition> items = new Dictionary<string, ItemDefinition>
        {
            ["tiny-bag"] = new ItemDefinition("tiny-bag", "Tiny Bag", "", ItemCategory.Container, 1, false, 1, 0, 0, EquipmentSlot.Backpack, 0, 0, 0, 1),
            [ShellItemId] = new ItemDefinition(ShellItemId, "Beetle Shell", "", ItemCategory.QuestItem, 2, true, 100, 0, 0, null, 0, 0, 0, 0),
            [CoinItemId] = new ItemDefinition(CoinItemId, "Copper Coin", "", ItemCategory.Coin, 1, true, 100, 1, 1, null, 0, 0, 0, 0),
            [FlaskItemId] = new ItemDefinition(FlaskItemId, "Small Health Flask", "", ItemCategory.Consumable, 5, true, 10, 10, 2, null, 0, 0, 0, 0),
        };

        var service = new QuestService(new Dictionary<string, QuestDefinition> { ["q1"] = BuildQuest() });
        var log = new QuestLog();

        var inv = new Inventory(items);
        inv.EquipBackpack(new ItemStack("tiny-bag", 1));
        inv.PickUpItem(ShellItemId, 1);

        service.Accept(log, "q1", new TestClock());
        QuestProgress? progress;
        log.TryGetMutable("q1", out progress);
        progress!.Objectives[0].CurrentQuantity = 5;
        progress.Objectives[0].Completed = true;
        progress.State = QuestState.ReadyToTurnIn;

        QuestProgressUpdate? update = service.TurnIn(log, "q1", new TestClock(), inv, items, out string? error);

        update.Should().BeNull();
        error.Should().NotBeNull();
    }

    private sealed class FakeDoorState : IDoorStateProvider
    {
        private readonly HashSet<string> _unlocked = new(StringComparer.OrdinalIgnoreCase);

        public void Unlock(string doorId) => _unlocked.Add(doorId);

        public bool IsUnlocked(string doorId) => _unlocked.Contains(doorId);
    }

    private static QuestDefinition BuildQuestWithDoorPrereq(string questId, string doorId, string reason)
    {
        return new QuestDefinition(
            questId,
            "Gated",
            "Gated by a door.",
            "harbor-keeper",
            "harbor-keeper",
            new List<QuestObjectiveDefinition>
            {
                new("collect-anything", "Collect anything", QuestObjectiveType.CollectItem, ShellItemId, 1),
            },
            new List<QuestRewardDefinition>
            {
                new(QuestRewardType.Experience, string.Empty, 10),
            },
            new List<QuestUnlockDefinition>(),
            new List<QuestPrerequisiteDefinition>
            {
                new(QuestPrerequisiteType.Door, doorId, reason),
            });
    }

    private static QuestDefinition BuildQuestWithQuestPrereq(string questId, string prereqQuestId, string reason)
    {
        return new QuestDefinition(
            questId,
            "Follow-up",
            "Requires another quest done.",
            "harbor-keeper",
            "harbor-keeper",
            new List<QuestObjectiveDefinition>
            {
                new("collect-anything", "Collect anything", QuestObjectiveType.CollectItem, ShellItemId, 1),
            },
            new List<QuestRewardDefinition>
            {
                new(QuestRewardType.Experience, string.Empty, 10),
            },
            new List<QuestUnlockDefinition>(),
            new List<QuestPrerequisiteDefinition>
            {
                new(QuestPrerequisiteType.Quest, prereqQuestId, reason),
            });
    }

    [Fact]
    public void Accept_rejects_when_door_prerequisite_is_locked()
    {
        var service = new QuestService(new Dictionary<string, QuestDefinition>
        {
            ["gated"] = BuildQuestWithDoorPrereq("gated", "old-cellar-door", "The Old Cellars are sealed."),
        });
        var log = new QuestLog();
        var doors = new FakeDoorState();

        QuestProgressUpdate? update = service.Accept(log, "gated", new TestClock(), doors);

        update.Should().BeNull();
        QuestProgress? progress = log.Get("gated");
        progress.Should().NotBeNull();
        progress!.State.Should().Be(QuestState.NotStarted, "locked quest must not be promoted to InProgress");
    }

    [Fact]
    public void Accept_succeeds_when_door_prerequisite_is_unlocked()
    {
        var service = new QuestService(new Dictionary<string, QuestDefinition>
        {
            ["gated"] = BuildQuestWithDoorPrereq("gated", "old-cellar-door", "The Old Cellars are sealed."),
        });
        var log = new QuestLog();
        var doors = new FakeDoorState();
        doors.Unlock("old-cellar-door");

        QuestProgressUpdate? update = service.Accept(log, "gated", new TestClock(), doors);

        update.Should().NotBeNull();
        update!.Progress.State.Should().Be(QuestState.InProgress);
    }

    [Fact]
    public void Accept_rejects_when_quest_prerequisite_not_completed()
    {
        var service = new QuestService(new Dictionary<string, QuestDefinition>
        {
            ["gate"] = BuildQuest(),
            ["followup"] = BuildQuestWithQuestPrereq("followup", "gate", "Clear the cellar first."),
        });
        var log = new QuestLog();

        QuestProgressUpdate? update = service.Accept(log, "followup", new TestClock());

        update.Should().BeNull();
        QuestProgress? progress = log.Get("followup");
        progress!.State.Should().Be(QuestState.NotStarted);
    }

    [Fact]
    public void Accept_succeeds_when_quest_prerequisite_completed()
    {
        var service = new QuestService(new Dictionary<string, QuestDefinition>
        {
            ["gate"] = BuildQuest(),
            ["followup"] = BuildQuestWithQuestPrereq("followup", "gate", "Clear the cellar first."),
        });
        var log = new QuestLog();

        service.Accept(log, "gate", new TestClock());
        log.TryGetMutable("gate", out QuestProgress? gateProgress);
        gateProgress!.State = QuestState.Completed;
        gateProgress.CompletedAt = new DateTimeOffset(2026, 1, 2, 0, 0, 0, TimeSpan.Zero);

        QuestProgressUpdate? update = service.Accept(log, "followup", new TestClock());

        update.Should().NotBeNull();
        update!.Progress.State.Should().Be(QuestState.InProgress);
    }

    [Fact]
    public void GetPrerequisiteReason_returns_null_when_all_met()
    {
        var service = new QuestService(new Dictionary<string, QuestDefinition>
        {
            ["gated"] = BuildQuestWithDoorPrereq("gated", "old-cellar-door", "The Old Cellars are sealed."),
        });
        var doors = new FakeDoorState();
        doors.Unlock("old-cellar-door");

        string? reason = service.GetPrerequisiteReason(
            service.Get("gated")!,
            new QuestLog(),
            doors);

        reason.Should().BeNull();
    }

    [Fact]
    public void GetPrerequisiteReason_returns_first_unmet_reason()
    {
        var service = new QuestService(new Dictionary<string, QuestDefinition>
        {
            ["gated"] = BuildQuestWithDoorPrereq("gated", "old-cellar-door", "The Old Cellars are sealed."),
        });
        var doors = new FakeDoorState();

        string? reason = service.GetPrerequisiteReason(
            service.Get("gated")!,
            new QuestLog(),
            doors);

        reason.Should().Be("The Old Cellars are sealed.");
    }
}
