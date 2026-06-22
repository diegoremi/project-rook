namespace ProjectRook.Game.Skills;

public static class SkillProgressTable
{
    public const int MaxLevel = 10;
    public const int MinLevel = 1;

    private static readonly int[] CumulativeProgressByLevel =
    {
        0,
        50,
        150,
        300,
        600,
        1000,
        1500,
        2200,
        3000,
        4500,
    };

    public static int LevelForProgress(int progress)
    {
        if (progress < 0)
        {
            progress = 0;
        }

        int level = MinLevel;
        for (int i = 1; i < CumulativeProgressByLevel.Length; i++)
        {
            if (progress >= CumulativeProgressByLevel[i])
            {
                level = i + 1;
            }
        }

        return Math.Min(level, MaxLevel);
    }
}
