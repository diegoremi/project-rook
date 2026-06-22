using ProjectRook.Domain;

namespace ProjectRook.Game.Quests;

public interface IDoorStateProvider
{
    bool IsUnlocked(string doorId);
}

public sealed class QuestError
{
    public const string AlreadyAccepted = "Quest already accepted.";
    public const string NotInProgress = "Quest is not in progress.";
    public const string NotReadyToTurnIn = "Quest objectives are not complete yet.";
    public const string AlreadyCompleted = "Quest has already been completed.";
    public const string UnknownQuest = "Unknown quest.";
    public const string WrongNpc = "This is not the NPC you should turn this quest in to.";
    public const string NotOffered = "This NPC does not offer that quest.";
    public const string PrerequisiteNotMet = "Quest prerequisites are not met.";
}

public sealed class QuestProgressUpdate
{
    public required QuestProgress Progress { get; init; }
    public required bool TurnedIn { get; init; }
    public required IReadOnlyList<QuestRewardDefinition> AppliedRewards { get; init; }
    public required IReadOnlyList<QuestUnlockDefinition> AppliedUnlocks { get; init; }
}

public sealed class QuestService
{
    private readonly IReadOnlyDictionary<string, QuestDefinition> _definitions;

    public QuestService(IReadOnlyDictionary<string, QuestDefinition> definitions)
    {
        _definitions = definitions ?? throw new ArgumentNullException(nameof(definitions));
    }

    public IReadOnlyList<QuestDefinition> Definitions => _definitions.Values.ToList();

    public QuestDefinition? Get(string questId)
    {
        return _definitions.GetValueOrDefault(questId);
    }

    public QuestProgressUpdate? Accept(
        QuestLog log,
        string questId,
        IClock clock,
        IDoorStateProvider? doorState = null)
    {
        if (!_definitions.TryGetValue(questId, out QuestDefinition? def))
        {
            return null;
        }

        QuestProgress progress = log.GetOrCreate(questId, def);
        if (progress.State != QuestState.NotStarted)
        {
            return null;
        }

        if (HasUnmetPrerequisites(def, log, doorState, out string? reason))
        {
            return null;
        }

        progress.State = QuestState.InProgress;
        progress.StartedAt = clock.UtcNow;
        // Re-read current quantity from inventory is the caller's responsibility
        // (this is just state transition); UpdateProgressFromInventory follows.
        return new QuestProgressUpdate
        {
            Progress = progress.Clone(),
            TurnedIn = false,
            AppliedRewards = Array.Empty<QuestRewardDefinition>(),
            AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
        };
    }

    public bool HasUnmetPrerequisites(
        QuestDefinition def,
        QuestLog log,
        IDoorStateProvider? doorState,
        out string? reason)
    {
        reason = null;
        if (def.Prerequisites is null || def.Prerequisites.Count == 0)
        {
            return false;
        }

        foreach (QuestPrerequisiteDefinition prereq in def.Prerequisites)
        {
            switch (prereq.Type)
            {
                case QuestPrerequisiteType.Door:
                    if (doorState is null || !doorState.IsUnlocked(prereq.TargetId))
                    {
                        reason = prereq.Reason;
                        return true;
                    }
                    break;
                case QuestPrerequisiteType.Quest:
                    if (!_definitions.TryGetValue(prereq.TargetId, out QuestDefinition? prereqDef))
                    {
                        reason = prereq.Reason;
                        return true;
                    }
                    QuestProgress? prereqProgress = log.Get(prereq.TargetId);
                    if (prereqProgress is null || prereqProgress.State != QuestState.Completed)
                    {
                        reason = prereq.Reason;
                        return true;
                    }
                    break;
            }
        }

        return false;
    }

    public string? GetPrerequisiteReason(
        QuestDefinition def,
        QuestLog log,
        IDoorStateProvider? doorState)
    {
        return HasUnmetPrerequisites(def, log, doorState, out string? reason) ? reason : null;
    }

    public QuestProgressUpdate? UpdateProgressFromInventory(
        QuestLog log,
        string questId,
        IReadOnlyDictionary<string, int> inventoryQuantities)
    {
        if (!_definitions.TryGetValue(questId, out QuestDefinition? def))
        {
            return null;
        }

        QuestProgress? progress;
        log.TryGetMutable(questId, out progress);
        if (progress is null || progress.State != QuestState.InProgress)
        {
            return null;
        }

        bool anyChange = false;
        bool allComplete = true;
        foreach (QuestObjectiveDefinition objDef in def.Objectives)
        {
            QuestObjectiveProgress? objProgress = progress.Objectives
                .FirstOrDefault(o => o.ObjectiveId == objDef.Id);
            if (objProgress is null)
            {
                continue;
            }
            if (objDef.Type == QuestObjectiveType.CollectItem)
            {
                inventoryQuantities.TryGetValue(objDef.ItemId, out int owned);
                int clamped = Math.Min(owned, objDef.RequiredQuantity);
                if (clamped != objProgress.CurrentQuantity)
                {
                    objProgress.CurrentQuantity = clamped;
                    anyChange = true;
                }
                if (clamped >= objDef.RequiredQuantity && !objProgress.Completed)
                {
                    objProgress.Completed = true;
                    anyChange = true;
                }
                if (!objProgress.Completed)
                {
                    allComplete = false;
                }
            }
        }

        if (allComplete && progress.State == QuestState.InProgress)
        {
            progress.State = QuestState.ReadyToTurnIn;
            anyChange = true;
        }

        if (!anyChange)
        {
            return null;
        }

        return new QuestProgressUpdate
        {
            Progress = progress.Clone(),
            TurnedIn = false,
            AppliedRewards = Array.Empty<QuestRewardDefinition>(),
            AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
        };
    }

    public QuestProgressUpdate? TurnIn(
        QuestLog log,
        string questId,
        IClock clock,
        Inventory inventory,
        IReadOnlyDictionary<string, ItemDefinition> itemDefinitions,
        out string? error)
    {
        error = null;
        if (!_definitions.TryGetValue(questId, out QuestDefinition? def))
        {
            error = QuestError.UnknownQuest;
            return null;
        }

        QuestProgress? progress;
        log.TryGetMutable(questId, out progress);
        if (progress is null)
        {
            error = QuestError.UnknownQuest;
            return null;
        }

        if (progress.State == QuestState.Completed)
        {
            error = QuestError.AlreadyCompleted;
            return null;
        }

        if (progress.State != QuestState.ReadyToTurnIn)
        {
            error = QuestError.NotReadyToTurnIn;
            return null;
        }

        if (inventory.Backpack.Capacity == 0)
        {
            error = "No backpack equipped.";
            return null;
        }

        // First make sure the reward items will all fit. We use the existing
        // quantity check so a partially-fitting reward is detected up front.
        foreach (QuestRewardDefinition reward in def.Rewards)
        {
            if (reward.Type != QuestRewardType.Item)
            {
                continue;
            }
            if (!itemDefinitions.TryGetValue(reward.ItemId, out ItemDefinition? defn))
            {
                error = $"Unknown reward item: '{reward.ItemId}'.";
                return null;
            }
            if (!inventory.CanAddItem(reward.ItemId, reward.Quantity))
            {
                error = $"Not enough space for {reward.Quantity}x {defn.Name}.";
                return null;
            }
        }

        var appliedRewards = new List<QuestRewardDefinition>();
        var appliedUnlocks = new List<QuestUnlockDefinition>();

        foreach (QuestRewardDefinition reward in def.Rewards)
        {
            if (reward.Type == QuestRewardType.Experience)
            {
                appliedRewards.Add(reward);
                continue;
            }

            if (reward.Type == QuestRewardType.Item)
            {
                InventoryResult addResult = inventory.PickUpItem(reward.ItemId, reward.Quantity);
                if (!addResult.Success)
                {
                    // Roll back: the previous reward items are now in the
                    // backpack; remove them again so a failed turn-in leaves
                    // no state behind.
                    RollBackRewards(appliedRewards, inventory, itemDefinitions);
                    error = addResult.Message ?? "Cannot deliver reward.";
                    return null;
                }
                appliedRewards.Add(reward);
            }
        }

        // Consume the items the player is delivering. If any of these fails
        // the rewards stay in the backpack — that is acceptable because the
        // quest is still in ReadyToTurnIn and the player can try again.
        foreach (QuestObjectiveDefinition obj in def.Objectives)
        {
            if (obj.Type != QuestObjectiveType.CollectItem)
            {
                continue;
            }
            InventoryResult remove = inventory.RemoveItemQuantity(obj.ItemId, obj.RequiredQuantity);
            if (!remove.Success)
            {
                error = $"Missing {obj.RequiredQuantity}x {obj.ItemId} to turn in.";
                RollBackRewards(appliedRewards, inventory, itemDefinitions);
                return null;
            }
        }

        progress.State = QuestState.Completed;
        progress.CompletedAt = clock.UtcNow;

        appliedUnlocks.AddRange(def.Unlocks);

        return new QuestProgressUpdate
        {
            Progress = progress.Clone(),
            TurnedIn = true,
            AppliedRewards = appliedRewards,
            AppliedUnlocks = appliedUnlocks,
        };
    }

    private static void RollBackRewards(
        IReadOnlyList<QuestRewardDefinition> applied,
        Inventory inventory,
        IReadOnlyDictionary<string, ItemDefinition> itemDefinitions)
    {
        // Roll back in reverse order to keep partial state consistent.
        for (int i = applied.Count - 1; i >= 0; i--)
        {
            QuestRewardDefinition reward = applied[i];
            if (reward.Type != QuestRewardType.Item)
            {
                continue;
            }
            inventory.RemoveItemQuantity(reward.ItemId, reward.Quantity);
        }
    }

    public QuestProgressUpdate? ConsumeRequiredItems(
        QuestLog log,
        string questId,
        Inventory inventory)
    {
        if (!_definitions.TryGetValue(questId, out QuestDefinition? def))
        {
            return null;
        }

        QuestProgress? progress;
        log.TryGetMutable(questId, out progress);
        if (progress is null || progress.State != QuestState.ReadyToTurnIn)
        {
            return null;
        }

        foreach (QuestObjectiveDefinition obj in def.Objectives)
        {
            if (obj.Type != QuestObjectiveType.CollectItem)
            {
                continue;
            }
            InventoryResult remove = inventory.RemoveItemQuantity(obj.ItemId, obj.RequiredQuantity);
            if (!remove.Success)
            {
                // Should never happen because we only set ReadyToTurnIn after the count matches.
                return null;
            }
        }

        return new QuestProgressUpdate
        {
            Progress = progress.Clone(),
            TurnedIn = false,
            AppliedRewards = Array.Empty<QuestRewardDefinition>(),
            AppliedUnlocks = Array.Empty<QuestUnlockDefinition>(),
        };
    }
}
