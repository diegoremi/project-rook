namespace ProjectRook.Game.Progression;

public sealed class LevelUpResult
{
    public required int OldLevel { get; init; }
    public required int NewLevel { get; init; }
    public required int MaxHealth { get; init; }
    public required int Attack { get; init; }
    public required int Defense { get; init; }
    public required int MaxCarryWeight { get; init; }
    public required int Health { get; init; }
    public required bool Changed { get; init; }
}

public static class LevelUpService
{
    public static LevelUpResult Apply(int newLevel, int currentLevel, int currentHealth, int currentMaxHealth)
    {
        int clampedLevel = Math.Clamp(newLevel, ExperienceTable.MinLevel, ExperienceTable.MaxLevel);

        int newMaxHealth = ExperienceTable.MaxHealthFor(clampedLevel);
        int newAttack = ExperienceTable.AttackFor(clampedLevel);
        int newDefense = ExperienceTable.DefenseFor(clampedLevel);
        int newMaxCarryWeight = ExperienceTable.MaxCarryWeightFor(clampedLevel);

        int restoredHealth;
        if (clampedLevel > currentLevel)
        {
            int minRestored = newMaxHealth / ExperienceTable.LevelUpHealthRestoredFraction;
            restoredHealth = Math.Max(currentHealth, minRestored);
        }
        else
        {
            restoredHealth = currentHealth;
        }
        restoredHealth = Math.Clamp(restoredHealth, 0, newMaxHealth);

        bool changed = clampedLevel != currentLevel
            || newMaxHealth != currentMaxHealth;

        return new LevelUpResult
        {
            OldLevel = currentLevel,
            NewLevel = clampedLevel,
            MaxHealth = newMaxHealth,
            Attack = newAttack,
            Defense = newDefense,
            MaxCarryWeight = newMaxCarryWeight,
            Health = restoredHealth,
            Changed = changed,
        };
    }
}
