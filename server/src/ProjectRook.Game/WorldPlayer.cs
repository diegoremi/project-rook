using ProjectRook.Domain;
using ProjectRook.Game.Skills;

namespace ProjectRook.Game;

public sealed record WorldPlayer(
    string PlayerId,
    Position Position,
    int Health,
    int MaxHealth,
    int Attack,
    int Defense,
    bool IsAlive,
    DateTimeOffset LastAttackAt,
    int MaxCarryWeight,
    CharacterSkills Skills);
