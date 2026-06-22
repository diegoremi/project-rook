using ProjectRook.Domain;

namespace ProjectRook.Game;

public abstract record GameEvent;

public sealed record CreatureMovedGameEvent(
    string CreatureId,
    int X,
    int Y,
    string Direction) : GameEvent;

public sealed record CreatureSpawnedGameEvent(
    string CreatureId,
    string Name,
    int X,
    int Y,
    int Health,
    int MaxHealth,
    string Direction) : GameEvent;

public sealed record CreatureDiedGameEvent(
    string CreatureId,
    string KillerPlayerId) : GameEvent;

public sealed record CreatureRespawnedGameEvent(
    string CreatureId,
    int X,
    int Y) : GameEvent;

public sealed record CreatureDamagedGameEvent(
    string CreatureId,
    int Damage,
    int RemainingHealth,
    string AttackerPlayerId) : GameEvent;

public sealed record PlayerDamagedGameEvent(
    string PlayerId,
    string CreatureId,
    int Damage,
    int RemainingHealth,
    int MaxHealth) : GameEvent;

public sealed record PlayerDefeatedGameEvent(
    string PlayerId,
    string CreatureId) : GameEvent;

public sealed record ExperienceAwardedGameEvent(
    string PlayerId,
    int ExperienceGained,
    int TotalExperience) : GameEvent;

public sealed record CorpseCreatedGameEvent(
    string CorpseId,
    int X,
    int Y,
    string CreatureName,
    IReadOnlyList<LootItem> Items) : GameEvent;
