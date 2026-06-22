namespace ProjectRook.Game.Skills;

public sealed class SkillProgress
{
    public SkillType Skill { get; set; }
    public int Progress { get; set; }
    public int Level { get; set; }

    public SkillProgress Clone()
    {
        return new SkillProgress
        {
            Skill = Skill,
            Progress = Progress,
            Level = Level,
        };
    }
}
