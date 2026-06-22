using ProjectRook.Domain;

namespace ProjectRook.Game;

public sealed class CreatureInstance
{
    public string Id { get; }
    public CreatureDefinition Definition { get; }
    public Position Position { get; set; }
    public Direction Direction { get; set; }
    public int Health { get; set; }
    public CreatureState State { get; set; }
    public Position SpawnPosition { get; }
    public string? TargetPlayerId { get; set; }
    public DateTimeOffset LastMoveAt { get; set; }
    public DateTimeOffset LastAttackAt { get; set; }
    public DateTimeOffset DiedAt { get; set; }
    public bool ExperienceAwarded { get; set; }

    public CreatureDefinition DefinitionRef => Definition;
    public bool IsAlive => State != CreatureState.Dead && Health > 0;
    public bool IsDead => State == CreatureState.Dead || Health <= 0;

    public CreatureInstance(string id, CreatureDefinition definition, Position spawnPosition)
    {
        Id = id;
        Definition = definition;
        SpawnPosition = spawnPosition;
        Position = spawnPosition;
        Direction = Direction.South;
        Health = definition.MaxHealth;
        State = CreatureState.Idle;
        TargetPlayerId = null;
        LastMoveAt = DateTimeOffset.MinValue;
        LastAttackAt = DateTimeOffset.MinValue;
        DiedAt = DateTimeOffset.MinValue;
        ExperienceAwarded = false;
    }

    public void ResetForRespawn()
    {
        Position = SpawnPosition;
        Direction = Direction.South;
        Health = Definition.MaxHealth;
        State = CreatureState.Idle;
        TargetPlayerId = null;
        LastMoveAt = DateTimeOffset.MinValue;
        LastAttackAt = DateTimeOffset.MinValue;
        DiedAt = DateTimeOffset.MinValue;
        ExperienceAwarded = false;
    }
}
