namespace ProjectRook.Game.Skills;

public sealed class CharacterSkills
{
    private readonly Dictionary<SkillType, SkillProgress> _byType;

    public CharacterSkills()
    {
        _byType = new Dictionary<SkillType, SkillProgress>();
        foreach (SkillType type in Enum.GetValues<SkillType>())
        {
            _byType[type] = new SkillProgress { Skill = type, Progress = 0, Level = 1 };
        }
    }

    public IReadOnlyList<SkillProgress> All => _byType.Values.Select(p => p.Clone()).ToList();

    public SkillProgress Get(SkillType type)
    {
        return _byType.TryGetValue(type, out SkillProgress? progress)
            ? progress.Clone()
            : new SkillProgress { Skill = type, Progress = 0, Level = 1 };
    }

    public SkillProgress GetMutable(SkillType type)
    {
        if (!_byType.TryGetValue(type, out SkillProgress? progress))
        {
            progress = new SkillProgress { Skill = type, Progress = 0, Level = 1 };
            _byType[type] = progress;
        }
        return progress;
    }
}
