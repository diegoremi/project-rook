namespace ProjectRook.Game.Skills;

public sealed class SkillProgressDelta
{
    public required SkillType Skill { get; init; }
    public required int Progress { get; init; }
    public required int Level { get; init; }
    public required int LevelsGained { get; init; }
    public required bool Changed { get; init; }
}

public static class SkillService
{
    public const int AttackProgressOnHit = 1;
    public const int ShieldingProgressOnBlock = 1;

    public static SkillProgressDelta ApplyProgress(CharacterSkills skills, SkillType type, int points)
    {
        ArgumentNullException.ThrowIfNull(skills);
        if (points < 0)
        {
            points = 0;
        }

        SkillProgress progress = skills.GetMutable(type);
        int oldLevel = progress.Level;
        int oldProgress = progress.Progress;

        progress.Progress = oldProgress + points;
        progress.Level = SkillProgressTable.LevelForProgress(progress.Progress);

        bool changed = progress.Progress != oldProgress || progress.Level != oldLevel;
        int levelsGained = Math.Max(0, progress.Level - oldLevel);

        return new SkillProgressDelta
        {
            Skill = type,
            Progress = progress.Progress,
            Level = progress.Level,
            LevelsGained = levelsGained,
            Changed = changed,
        };
    }

    public static IReadOnlyList<SkillInfo> Snapshot(CharacterSkills skills)
    {
        ArgumentNullException.ThrowIfNull(skills);
        return skills.All
            .Select(p => new SkillInfo(p.Skill.ToString(), p.Progress, p.Level))
            .ToList();
    }
}

public sealed record SkillInfo(string SkillType, int Progress, int Level);
