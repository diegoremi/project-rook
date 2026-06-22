namespace ProjectRook.Game.Quests;

public enum QuestState
{
    NotStarted = 0,
    InProgress = 1,
    ReadyToTurnIn = 2,
    Completed = 3,
}

public enum QuestObjectiveType
{
    CollectItem,
}

public sealed record QuestObjectiveDefinition(
    string Id,
    string Description,
    QuestObjectiveType Type,
    string ItemId,
    int RequiredQuantity);

public enum QuestRewardType
{
    Item,
    Experience,
    Coin,
}

public sealed record QuestRewardDefinition(
    QuestRewardType Type,
    string ItemId,
    int Quantity);

public enum QuestUnlockType
{
    Door,
}

public sealed record QuestUnlockDefinition(
    QuestUnlockType Type,
    string DoorId);

public enum QuestPrerequisiteType
{
    Door,
    Quest,
}

public sealed record QuestPrerequisiteDefinition(
    QuestPrerequisiteType Type,
    string TargetId,
    string Reason);

public sealed record QuestDefinition(
    string Id,
    string Name,
    string Description,
    string GiverNpcId,
    string TurnInNpcId,
    IReadOnlyList<QuestObjectiveDefinition> Objectives,
    IReadOnlyList<QuestRewardDefinition> Rewards,
    IReadOnlyList<QuestUnlockDefinition> Unlocks,
    IReadOnlyList<QuestPrerequisiteDefinition>? Prerequisites = null);
