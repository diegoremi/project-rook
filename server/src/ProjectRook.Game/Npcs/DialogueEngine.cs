using ProjectRook.Game.Quests;

namespace ProjectRook.Game.Npcs;

public enum DialogueAction
{
    None,
    OpenShop,
    Heal,
    Farewell,
    AcceptQuest,
    TurnInQuest,
    OpenBank,
    ConvertCoins,
}

public sealed class DialogueResponse
{
    public string Text { get; init; } = string.Empty;
    public DialogueAction Action { get; init; } = DialogueAction.None;
    public string? NpcName { get; init; }
    public string? QuestId { get; init; }

    public static DialogueResponse Greet(string npcName, string text)
    {
        return new DialogueResponse { Text = text, NpcName = npcName };
    }

    public static DialogueResponse Say(string npcName, string text, DialogueAction action = DialogueAction.None, string? questId = null)
    {
        return new DialogueResponse { Text = text, Action = action, NpcName = npcName, QuestId = questId };
    }
}

public sealed class DialogueEngine
{
    private static readonly char[] Separators = [' ', '\t', '\r', '\n'];

    /// <summary>
    /// All quest definitions known to the engine. Populated by the host
    /// (GameHub wires this from <c>QuestService.Definitions</c>) so the
    /// engine can answer <c>quests</c> keyword queries and accept-by-id
    /// without leaking engine state.
    /// </summary>
    public IReadOnlyDictionary<string, QuestDefinition> QuestDefinitions { get; set; }
        = new Dictionary<string, QuestDefinition>();

    public DialogueResponse Greet(NpcInstance npc)
    {
        return DialogueResponse.Greet(npc.Definition.Name, npc.Definition.Greeting);
    }

    public DialogueResponse Say(
        NpcInstance npc,
        string input,
        IReadOnlyList<QuestProgressUpdate>? questContext = null,
        IDoorStateProvider? doorState = null,
        QuestLog? questLog = null)
    {
        ArgumentNullException.ThrowIfNull(npc);
        if (string.IsNullOrWhiteSpace(input))
        {
            return DialogueResponse.Say(npc.Definition.Name, "Say something like 'help' to see what I can do.");
        }

        string[] tokens = input.Trim().ToLowerInvariant().Split(Separators, StringSplitOptions.RemoveEmptyEntries);
        if (tokens.Length == 0)
        {
            return DialogueResponse.Say(npc.Definition.Name, "Say something like 'help' to see what I can do.");
        }

        string keyword = tokens[0];
        string argument = tokens.Length > 1 ? tokens[1] : string.Empty;

        // Quest-aware shortcuts: 'progress', 'accept', 'deliver' from the
        // keyword set are reinterpreted by inspecting the quest log.
        if (questContext is not null)
        {
            if (keyword == "quests")
            {
                return ListAvailableQuests(npc, questContext);
            }

            DialogueResponse? questResponse = TryQuestShortcut(npc, keyword, argument, questContext, doorState, questLog);
            if (questResponse is not null)
            {
                return questResponse;
            }
        }

        if (npc.Definition.Keywords.TryGetValue(keyword, out string? response))
        {
            return InterpretAction(npc, response);
        }

        return DialogueResponse.Say(npc.Definition.Name,
            $"I don't understand '{input}'. Say 'help' to see what I know.");
    }

    private DialogueResponse ListAvailableQuests(NpcInstance npc, IReadOnlyList<QuestProgressUpdate> questContext)
    {
        var lines = new List<string>();
        HashSet<string> inLog = new(StringComparer.OrdinalIgnoreCase);

        foreach (QuestProgressUpdate update in questContext)
        {
            inLog.Add(update.Progress.QuestId);
        }

        foreach (QuestDefinition def in this.QuestDefinitions.Values)
        {
            if (!string.Equals(def.GiverNpcId, npc.Definition.Id, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            if (inLog.Contains(def.Id))
            {
                continue;
            }

            lines.Add($"  - {def.Name} ({def.Id})");
        }

        string body = lines.Count == 0
            ? "I have nothing for you right now."
            : "I can offer you:\n" + string.Join("\n", lines) + "\nSay \"accept <quest-id>\" to start one.";

        return DialogueResponse.Say(npc.Definition.Name, body, DialogueAction.None);
    }

    public static string NormalizeKeyword(string keyword)
    {
        string[] tokens = keyword.Trim().ToLowerInvariant().Split(Separators, StringSplitOptions.RemoveEmptyEntries);
        return tokens.Length == 0 ? string.Empty : tokens[0];
    }

    private DialogueResponse? TryQuestShortcut(
        NpcInstance npc,
        string keyword,
        string argument,
        IReadOnlyList<QuestProgressUpdate> questContext,
        IDoorStateProvider? doorState,
        QuestLog? questLog)
    {
        if (keyword != "accept" && keyword != "progress" && keyword != "deliver")
        {
            return null;
        }

        // The player can name a specific quest ("accept rat-catcher") or omit
        // the id and get the same first-wins behaviour as before.
        // The keyword determines the state priority: 'deliver' prefers a
        // quest that is already ready to turn in, 'accept' prefers a quest
        // that has not been started, and 'progress' prefers an in-progress
        // quest. Without this priority, FirstOrDefault would pick whatever
        // quest happens to be first in the NPC's catalog and ignore the
        // player's intent (e.g. typing 'deliver' with a quest ready would
        // offer an unrelated NotStarted quest instead).
        QuestState[] statePriority = keyword switch
        {
            "deliver" => new[] { QuestState.ReadyToTurnIn, QuestState.InProgress, QuestState.NotStarted },
            "accept" => new[] { QuestState.NotStarted, QuestState.InProgress, QuestState.ReadyToTurnIn },
            "progress" => new[] { QuestState.InProgress, QuestState.ReadyToTurnIn, QuestState.NotStarted },
            _ => new[] { QuestState.NotStarted, QuestState.InProgress, QuestState.ReadyToTurnIn },
        };

        QuestProgressUpdate? relevant = null;
        if (string.IsNullOrEmpty(argument))
        {
            foreach (QuestState preferred in statePriority)
            {
                relevant = questContext.FirstOrDefault(q => q.Progress.State == preferred);
                if (relevant is not null)
                {
                    break;
                }
            }
        }
        else
        {
            foreach (QuestState preferred in statePriority)
            {
                relevant = questContext.FirstOrDefault(q =>
                    string.Equals(q.Progress.QuestId, argument, StringComparison.OrdinalIgnoreCase)
                    && q.Progress.State == preferred);
                if (relevant is not null)
                {
                    break;
                }
            }
        }

        if (relevant is null)
        {
            if (keyword == "accept" && !string.IsNullOrEmpty(argument))
            {
                return DialogueResponse.Say(
                    npc.Definition.Name,
                    $"I don't have a quest called '{argument}' for you.",
                    DialogueAction.None);
            }
            return null;
        }

        // Reject accept-by-id for a quest the NPC doesn't give.
        if (keyword == "accept"
            && !string.IsNullOrEmpty(argument)
            && this.QuestDefinitions.TryGetValue(argument, out QuestDefinition? crossDef)
            && !string.Equals(crossDef.GiverNpcId, npc.Definition.Id, StringComparison.OrdinalIgnoreCase))
        {
            return DialogueResponse.Say(
                npc.Definition.Name,
                $"'{crossDef.Name}' is not my quest to give.",
                DialogueAction.None);
        }

        if (keyword == "accept"
            && this.QuestDefinitions.TryGetValue(relevant.Progress.QuestId, out QuestDefinition? def)
            && def.Prerequisites is not null
            && def.Prerequisites.Count > 0)
        {
            string? prereqReason = ResolvePrerequisiteReason(def, doorState, questLog);
            if (prereqReason is not null)
            {
                return DialogueResponse.Say(
                    npc.Definition.Name,
                    prereqReason,
                    DialogueAction.None,
                    relevant.Progress.QuestId);
            }
        }

        QuestState state = relevant.Progress.State;
        string? offer = npc.Definition.Keywords.GetValueOrDefault("accept");
        string? progressLine = npc.Definition.Keywords.GetValueOrDefault("progress");
        string? deliverLine = npc.Definition.Keywords.GetValueOrDefault("deliver");

        if (keyword == "accept")
        {
            if (state == QuestState.NotStarted)
            {
                return DialogueResponse.Say(
                    npc.Definition.Name,
                    offer ?? "I have work for you.",
                    DialogueAction.AcceptQuest,
                    relevant.Progress.QuestId);
            }
            if (state == QuestState.InProgress)
            {
                return BuildProgressLine(npc, relevant, progressLine);
            }
            if (state == QuestState.ReadyToTurnIn)
            {
                return DialogueResponse.Say(
                    npc.Definition.Name,
                    deliverLine ?? "You are ready to deliver. Say 'deliver' to turn it in.",
                    DialogueAction.None,
                    relevant.Progress.QuestId);
            }
        }

        if (keyword == "progress")
        {
            if (state == QuestState.NotStarted)
            {
                return DialogueResponse.Say(
                    npc.Definition.Name,
                    progressLine ?? "You haven't started the work yet.",
                    DialogueAction.None);
            }
            if (state == QuestState.InProgress || state == QuestState.ReadyToTurnIn)
            {
                return BuildProgressLine(npc, relevant, null);
            }
        }

        if (keyword == "deliver")
        {
            if (state == QuestState.ReadyToTurnIn)
            {
                return DialogueResponse.Say(
                    npc.Definition.Name,
                    deliverLine ?? "Excellent. Let me take those shells.",
                    DialogueAction.TurnInQuest,
                    relevant.Progress.QuestId);
            }
            if (state == QuestState.InProgress)
            {
                return DialogueResponse.Say(
                    npc.Definition.Name,
                    "You don't have everything yet.",
                    DialogueAction.None);
            }
            if (state == QuestState.NotStarted)
            {
                return DialogueResponse.Say(
                    npc.Definition.Name,
                    offer ?? "I have work for you.",
                    DialogueAction.AcceptQuest,
                    relevant.Progress.QuestId);
            }
        }

        return null;
    }

    private static DialogueResponse BuildProgressLine(
        NpcInstance npc,
        QuestProgressUpdate relevant,
        string? fallback)
    {
        if (relevant.Progress.Objectives.Count == 0)
        {
            return DialogueResponse.Say(
                npc.Definition.Name,
                fallback ?? "No objectives yet.",
                DialogueAction.None);
        }

        var parts = relevant.Progress.Objectives
            .Select(o => $"{o.CurrentQuantity}/{o.Completed switch { true => "0", false => "?" }}")
            .ToList();

        QuestObjectiveProgress first = relevant.Progress.Objectives[0];
        string summary = $"You have brought {first.CurrentQuantity} of the required items. Keep going.";
        if (first.Completed)
        {
            summary = "You have everything I need. Say 'deliver' to turn it in.";
        }
        return DialogueResponse.Say(npc.Definition.Name, summary, DialogueAction.None);
    }

    private static DialogueResponse InterpretAction(NpcInstance npc, string response)
    {
        return response switch
        {
            NpcDefinition.OpenShopAction => new DialogueResponse
            {
                Text = "Take a look at my wares.",
                Action = DialogueAction.OpenShop,
                NpcName = npc.Definition.Name,
            },
            NpcDefinition.HealAction => new DialogueResponse
            {
                Text = "Let me tend to your wounds.",
                Action = DialogueAction.Heal,
                NpcName = npc.Definition.Name,
            },
            NpcDefinition.OpenBankAction => new DialogueResponse
            {
                Text = "Opening your account.",
                Action = DialogueAction.OpenBank,
                NpcName = npc.Definition.Name,
            },
            NpcDefinition.ConvertCoinsAction => new DialogueResponse
            {
                Text = "Consolidating your coins.",
                Action = DialogueAction.ConvertCoins,
                NpcName = npc.Definition.Name,
            },
            _ => DialogueResponse.Say(npc.Definition.Name, response),
        };
    }

    private string? ResolvePrerequisiteReason(
        QuestDefinition def,
        IDoorStateProvider? doorState,
        QuestLog? questLog)
    {
        if (def.Prerequisites is null)
        {
            return null;
        }

        foreach (QuestPrerequisiteDefinition prereq in def.Prerequisites)
        {
            if (prereq.Type == QuestPrerequisiteType.Door)
            {
                if (doorState is null || !doorState.IsUnlocked(prereq.TargetId))
                {
                    return prereq.Reason;
                }
            }
            else if (prereq.Type == QuestPrerequisiteType.Quest)
            {
                QuestProgress? prereqProgress = questLog?.Get(prereq.TargetId);
                if (prereqProgress is null || prereqProgress.State != QuestState.Completed)
                {
                    return prereq.Reason;
                }
            }
        }

        return null;
    }
}
