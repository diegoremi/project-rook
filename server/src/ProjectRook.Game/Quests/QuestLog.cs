namespace ProjectRook.Game.Quests;

public sealed class QuestObjectiveProgress
{
    public string ObjectiveId { get; set; } = string.Empty;
    public int CurrentQuantity { get; set; }
    public bool Completed { get; set; }

    public QuestObjectiveProgress Clone()
    {
        return new QuestObjectiveProgress
        {
            ObjectiveId = ObjectiveId,
            CurrentQuantity = CurrentQuantity,
            Completed = Completed,
        };
    }
}

public sealed class QuestProgress
{
    public string QuestId { get; set; } = string.Empty;
    public QuestState State { get; set; } = QuestState.NotStarted;
    public List<QuestObjectiveProgress> Objectives { get; set; } = new();
    public DateTimeOffset? StartedAt { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }

    public QuestProgress Clone()
    {
        return new QuestProgress
        {
            QuestId = QuestId,
            State = State,
            Objectives = Objectives.Select(o => o.Clone()).ToList(),
            StartedAt = StartedAt,
            CompletedAt = CompletedAt,
        };
    }
}

public sealed class QuestLog
{
    private readonly Dictionary<string, QuestProgress> _progressById = new();

    public IReadOnlyList<QuestProgress> All => _progressById.Values.Select(p => p.Clone()).ToList();

    public QuestProgress? Get(string questId)
    {
        if (!_progressById.TryGetValue(questId, out QuestProgress? progress))
        {
            return null;
        }
        return progress.Clone();
    }

    public bool TryGetMutable(string questId, out QuestProgress? progress)
    {
        if (_progressById.TryGetValue(questId, out QuestProgress? existing))
        {
            progress = existing;
            return true;
        }
        progress = null;
        return false;
    }

    public QuestProgress GetOrCreate(string questId, QuestDefinition definition)
    {
        if (_progressById.TryGetValue(questId, out QuestProgress? existing))
        {
            return existing;
        }

        var fresh = new QuestProgress
        {
            QuestId = questId,
            State = QuestState.NotStarted,
            Objectives = definition.Objectives
                .Select(o => new QuestObjectiveProgress
                {
                    ObjectiveId = o.Id,
                    CurrentQuantity = 0,
                    Completed = false,
                })
                .ToList(),
        };
        _progressById[questId] = fresh;
        return fresh;
    }

    public void Set(QuestProgress progress)
    {
        _progressById[progress.QuestId] = progress;
    }
}
