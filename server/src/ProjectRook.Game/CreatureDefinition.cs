namespace ProjectRook.Game;

public sealed record CreatureDefinition(
    string Id,
    string Name,
    int Level,
    int MaxHealth,
    int Attack,
    int Defense,
    int AttackRange,
    int AttackCooldownMs,
    int MoveCooldownMs,
    int DetectRange,
    int ChaseRange,
    int ExperienceReward,
    int RespawnMs,
    string? LootTableId)
{
    public TimeSpan AttackCooldown => TimeSpan.FromMilliseconds(AttackCooldownMs);
    public TimeSpan MoveCooldown => TimeSpan.FromMilliseconds(MoveCooldownMs);
    public TimeSpan RespawnDelay => TimeSpan.FromMilliseconds(RespawnMs);
}
