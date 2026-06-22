namespace ProjectRook.Game;

public readonly record struct AttackResult(
    bool IsSuccess,
    string? Reason,
    int Damage,
    int CreatureRemainingHealth,
    bool CreatureKilled,
    int ExperienceGained)
{
    public static AttackResult Fail(string reason)
    {
        return new AttackResult(false, reason, 0, 0, false, 0);
    }

    public static AttackResult Hit(int damage, int remainingHealth, bool killed, int experienceGained)
    {
        return new AttackResult(true, null, damage, remainingHealth, killed, experienceGained);
    }
}
