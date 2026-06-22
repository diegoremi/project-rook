namespace ProjectRook.Game.Progression;

public sealed class DeathPenaltyResult
{
    public required int XpLost { get; init; }
    public required int XpRemaining { get; init; }
    public required int OldLevel { get; init; }
    public required int NewLevel { get; init; }
    public required bool LevelDropped { get; init; }
    public required bool PenaltyApplied { get; init; }
    public required string Summary { get; init; }
}

public static class DeathPenalty
{
    public const int MinimumXpLoss = 5;
    public const int XpLossPerLevel = 5;
    public const int MinProtectedLevel = 2;

    public static DeathPenaltyResult Apply(int currentLevel, int currentExperience, int creatureLevel)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(currentLevel, ExperienceTable.MinLevel);

        if (currentLevel <= MinProtectedLevel)
        {
            return new DeathPenaltyResult
            {
                XpLost = 0,
                XpRemaining = currentExperience,
                OldLevel = currentLevel,
                NewLevel = currentLevel,
                LevelDropped = false,
                PenaltyApplied = false,
                Summary = "Your fate has been kind this time.",
            };
        }

        int rawLoss = Math.Max(MinimumXpLoss, currentLevel * XpLossPerLevel);
        int floor = ExperienceTable.RequiredExperienceFor(currentLevel - 1);
        int maxLossAllowed = Math.Max(0, currentExperience - floor);
        int xpLost = Math.Min(rawLoss, maxLossAllowed);

        int xpRemaining = currentExperience - xpLost;
        int newLevel = ExperienceTable.LevelForTotalExperience(xpRemaining);
        bool levelDropped = newLevel < currentLevel;
        string summary = levelDropped
            ? $"You drop to level {newLevel} and lose {xpLost} experience."
            : $"You lose {xpLost} experience.";

        _ = creatureLevel;

        return new DeathPenaltyResult
        {
            XpLost = xpLost,
            XpRemaining = xpRemaining,
            OldLevel = currentLevel,
            NewLevel = newLevel,
            LevelDropped = levelDropped,
            PenaltyApplied = xpLost > 0,
            Summary = summary,
        };
    }
}
