namespace ProjectRook.Game.Progression;

public static class ExperienceTable
{
    public const int MinLevel = 1;
    public const int MaxLevel = 8;
    public const int BaseMaxHealth = 100;
    public const int BaseAttack = 10;
    public const int BaseDefense = 5;
    public const int BaseCarryWeight = 100;
    public const int CarryWeightPerLevel = 15;
    public const int MaxHealthPerLevel = 15;
    public const int AttackPerLevel = 2;
    public const int DefensePerLevel = 1;
    public const int LevelUpHealthRestoredFraction = 2;

    private static readonly int[] RequiredExperienceByLevel =
    {
        0,
        0,
        50,
        170,
        390,
        750,
        1290,
        2070,
        3170,
    };

    public static int MaxLevelCap => MaxLevel;

    public static int RequiredExperienceFor(int level)
    {
        if (level < MinLevel)
        {
            level = MinLevel;
        }
        if (level > MaxLevel)
        {
            level = MaxLevel;
        }
        return RequiredExperienceByLevel[level];
    }

    public static int ExperienceBetween(int fromLevel, int toLevel)
    {
        if (fromLevel >= toLevel)
        {
            return 0;
        }
        return RequiredExperienceFor(toLevel) - RequiredExperienceFor(fromLevel);
    }

    public static int LevelForTotalExperience(int totalExperience)
    {
        if (totalExperience < 0)
        {
            totalExperience = 0;
        }

        int level = MinLevel;
        for (int l = MinLevel; l <= MaxLevel; l++)
        {
            if (totalExperience >= RequiredExperienceByLevel[l])
            {
                level = l;
            }
            else
            {
                break;
            }
        }

        return Math.Min(level, MaxLevel);
    }

    public static int MaxHealthFor(int level)
    {
        int clamped = Math.Clamp(level, MinLevel, MaxLevel);
        return BaseMaxHealth + (clamped - MinLevel) * MaxHealthPerLevel;
    }

    public static int AttackFor(int level)
    {
        int clamped = Math.Clamp(level, MinLevel, MaxLevel);
        return BaseAttack + (clamped - MinLevel) * AttackPerLevel;
    }

    public static int DefenseFor(int level)
    {
        int clamped = Math.Clamp(level, MinLevel, MaxLevel);
        return BaseDefense + (clamped - MinLevel) * DefensePerLevel;
    }

    public static int MaxCarryWeightFor(int level)
    {
        int clamped = Math.Clamp(level, MinLevel, MaxLevel);
        return BaseCarryWeight + (clamped - MinLevel) * CarryWeightPerLevel;
    }
}
