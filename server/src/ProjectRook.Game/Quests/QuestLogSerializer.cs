using System.Text.Json;

namespace ProjectRook.Game.Quests;

public static class QuestLogSerializer
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    public static string Serialize(QuestLog log)
    {
        var entries = log.All.Select(p => new
        {
            questId = p.QuestId,
            state = p.State.ToString(),
            startedAt = p.StartedAt,
            completedAt = p.CompletedAt,
            objectives = p.Objectives.Select(o => new
            {
                objectiveId = o.ObjectiveId,
                currentQuantity = o.CurrentQuantity,
                completed = o.Completed,
            }).ToArray(),
        }).ToArray();

        return JsonSerializer.Serialize(new { quests = entries }, JsonOptions);
    }

    public static QuestLog Deserialize(string? json, IReadOnlyDictionary<string, QuestDefinition> definitions)
    {
        var log = new QuestLog();
        if (string.IsNullOrWhiteSpace(json))
        {
            return log;
        }

        try
        {
            using JsonDocument doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("quests", out JsonElement questsEl)
                || questsEl.ValueKind != JsonValueKind.Array)
            {
                return log;
            }

            foreach (JsonElement questEl in questsEl.EnumerateArray())
            {
                string? questId = questEl.TryGetProperty("questId", out JsonElement idEl) ? idEl.GetString() : null;
                if (string.IsNullOrWhiteSpace(questId) || !definitions.TryGetValue(questId, out QuestDefinition? def))
                {
                    continue;
                }

                var progress = new QuestProgress
                {
                    QuestId = questId,
                    State = ParseState(questEl),
                };

                if (questEl.TryGetProperty("startedAt", out JsonElement startedEl)
                    && startedEl.ValueKind == JsonValueKind.String
                    && DateTimeOffset.TryParse(startedEl.GetString(), out DateTimeOffset started))
                {
                    progress.StartedAt = started;
                }
                if (questEl.TryGetProperty("completedAt", out JsonElement completedEl)
                    && completedEl.ValueKind == JsonValueKind.String
                    && DateTimeOffset.TryParse(completedEl.GetString(), out DateTimeOffset completed))
                {
                    progress.CompletedAt = completed;
                }

                if (questEl.TryGetProperty("objectives", out JsonElement objEl)
                    && objEl.ValueKind == JsonValueKind.Array)
                {
                    foreach (JsonElement o in objEl.EnumerateArray())
                    {
                        string? oid = o.TryGetProperty("objectiveId", out JsonElement id2) ? id2.GetString() : null;
                        int qty = o.TryGetProperty("currentQuantity", out JsonElement q) ? q.GetInt32() : 0;
                        bool done = o.TryGetProperty("completed", out JsonElement c) && c.GetBoolean();
                        if (oid is null)
                        {
                            continue;
                        }
                        progress.Objectives.Add(new QuestObjectiveProgress
                        {
                            ObjectiveId = oid,
                            CurrentQuantity = qty,
                            Completed = done,
                        });
                    }
                }

                log.Set(progress);
            }
        }
        catch (JsonException)
        {
            // Corrupted snapshot — start empty.
        }

        return log;
    }

    private static QuestState ParseState(JsonElement questEl)
    {
        if (!questEl.TryGetProperty("state", out JsonElement stateEl) || stateEl.ValueKind != JsonValueKind.String)
        {
            return QuestState.NotStarted;
        }
        return Enum.TryParse<QuestState>(stateEl.GetString(), ignoreCase: true, out QuestState state)
            ? state
            : QuestState.NotStarted;
    }
}
