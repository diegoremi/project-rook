using ProjectRook.Domain;

namespace ProjectRook.Game;

public sealed class CreatureManager
{
    private readonly Dictionary<string, CreatureDefinition> _definitions;
    private readonly List<CreatureInstance> _creatures = new();
    private readonly IClock _clock;
    private readonly IRandom _random;
    private readonly GameMap _map;
    private readonly object _lock = new();

    public CreatureManager(
        IReadOnlyDictionary<string, CreatureDefinition> definitions,
        IClock clock,
        IRandom random,
        GameMap map)
    {
        _definitions = new Dictionary<string, CreatureDefinition>(definitions);
        _clock = clock;
        _random = random;
        _map = map;
    }

    public IReadOnlyList<CreatureInstance> Creatures
    {
        get
        {
            lock (_lock)
            {
                return _creatures.ToList();
            }
        }
    }

    public CreatureInstance? GetCreature(string creatureId)
    {
        lock (_lock)
        {
            return _creatures.FirstOrDefault(c => c.Id == creatureId);
        }
    }

    public void Spawn(string definitionId, Position position)
    {
        if (!_definitions.TryGetValue(definitionId, out CreatureDefinition? def))
        {
            throw new ArgumentException($"Unknown creature definition: {definitionId}", nameof(definitionId));
        }

        if (!_map.IsWalkable(position.X, position.Y))
        {
            throw new ArgumentException($"Spawn position ({position.X}, {position.Y}) is not walkable.", nameof(position));
        }

        string instanceId = $"creature-{Guid.NewGuid():N}";
        var creature = new CreatureInstance(instanceId, def, position);
        lock (_lock)
        {
            _creatures.Add(creature);
        }
    }

    public IReadOnlyList<CreatureInstance> GetCreaturesInRange(Position source, int radius)
    {
        lock (_lock)
        {
            return _creatures
                .Where(c => c.IsAlive && InterestArea.IsInRange(source, c.Position, radius))
                .ToList();
        }
    }

    public AttackResult PlayerAttack(WorldPlayer attacker, string creatureId)
    {
        lock (_lock)
        {
            CreatureInstance? creature = _creatures.FirstOrDefault(c => c.Id == creatureId);
            if (creature is null)
            {
                return AttackResult.Fail("Target does not exist.");
            }

            if (creature.IsDead)
            {
                return AttackResult.Fail("Target is already dead.");
            }

            if (!attacker.IsAlive)
            {
                return AttackResult.Fail("You are defeated.");
            }

            int distance = ChebyshevDistance(attacker.Position, creature.Position);
            if (distance > 1)
            {
                return AttackResult.Fail("Target is out of range.");
            }

            DateTimeOffset now = _clock.UtcNow;
            if (now - attacker.LastAttackAt < TimeSpan.FromMilliseconds(500))
            {
                return AttackResult.Fail("Attack cooldown active.");
            }

            int damage = CombatFormula.CalculateDamage(attacker.Attack, creature.Definition.Defense, _random);
            creature.Health -= damage;

            bool killed = creature.Health <= 0;
            int experienceGained = 0;

            if (killed)
            {
                creature.Health = 0;
                creature.State = CreatureState.Dead;
                creature.DiedAt = now;
                creature.TargetPlayerId = null;

                if (!creature.ExperienceAwarded)
                {
                    experienceGained = creature.Definition.ExperienceReward;
                    creature.ExperienceAwarded = true;
                }
            }

            return AttackResult.Hit(damage, creature.Health, killed, experienceGained);
        }
    }

    public IReadOnlyList<GameEvent> Tick(IReadOnlyList<WorldPlayer> players)
    {
        List<GameEvent> events = new();
        DateTimeOffset now = _clock.UtcNow;

        lock (_lock)
        {
            foreach (CreatureInstance creature in _creatures)
            {
                ProcessCreatureTick(creature, players, now, events);
            }
        }

        return events;
    }

    private void ProcessCreatureTick(
        CreatureInstance creature,
        IReadOnlyList<WorldPlayer> players,
        DateTimeOffset now,
        List<GameEvent> events)
    {
        if (creature.State == CreatureState.Dead)
        {
            if (now - creature.DiedAt >= creature.Definition.RespawnDelay)
            {
                creature.ResetForRespawn();
                events.Add(new CreatureRespawnedGameEvent(creature.Id, creature.Position.X, creature.Position.Y));
            }
            return;
        }

        WorldPlayer? nearestPlayer = FindNearestAlivePlayer(creature, players, creature.Definition.DetectRange);

        switch (creature.State)
        {
            case CreatureState.Idle:
                ProcessIdle(creature, nearestPlayer, now, events);
                break;
            case CreatureState.Wandering:
                ProcessWandering(creature, nearestPlayer, now, events);
                break;
            case CreatureState.Chasing:
                ProcessChasing(creature, players, now, events);
                break;
            case CreatureState.Attacking:
                ProcessAttacking(creature, players, now, events);
                break;
            case CreatureState.Returning:
                ProcessReturning(creature, nearestPlayer, now, events);
                break;
        }
    }

    private void ProcessIdle(
        CreatureInstance creature,
        WorldPlayer? nearestPlayer,
        DateTimeOffset now,
        List<GameEvent> events)
    {
        if (nearestPlayer is not null)
        {
            creature.State = CreatureState.Chasing;
            creature.TargetPlayerId = nearestPlayer.PlayerId;
            return;
        }

        if (now - creature.LastMoveAt >= creature.Definition.MoveCooldown && _random.Next(0, 4) == 0)
        {
            creature.State = CreatureState.Wandering;
        }
    }

    private void ProcessWandering(
        CreatureInstance creature,
        WorldPlayer? nearestPlayer,
        DateTimeOffset now,
        List<GameEvent> events)
    {
        if (nearestPlayer is not null)
        {
            creature.State = CreatureState.Chasing;
            creature.TargetPlayerId = nearestPlayer.PlayerId;
            return;
        }

        if (now - creature.LastMoveAt < creature.Definition.MoveCooldown)
        {
            return;
        }

        Direction direction = GetRandomDirection();
        if (TryMoveCreature(creature, direction, now, events))
        {
            if (ChebyshevDistance(creature.Position, creature.SpawnPosition) > creature.Definition.ChaseRange)
            {
                creature.State = CreatureState.Returning;
            }
        }
        else
        {
            creature.State = CreatureState.Idle;
        }
    }

    private void ProcessChasing(
        CreatureInstance creature,
        IReadOnlyList<WorldPlayer> players,
        DateTimeOffset now,
        List<GameEvent> events)
    {
        WorldPlayer? target = FindTargetPlayer(creature, players);

        if (target is null || !target.IsAlive)
        {
            creature.State = CreatureState.Returning;
            creature.TargetPlayerId = null;
            return;
        }

        int distanceToTarget = ChebyshevDistance(creature.Position, target.Position);
        int distanceFromSpawn = ChebyshevDistance(creature.Position, creature.SpawnPosition);

        if (distanceFromSpawn > creature.Definition.ChaseRange)
        {
            creature.State = CreatureState.Returning;
            creature.TargetPlayerId = null;
            return;
        }

        if (distanceToTarget <= creature.Definition.AttackRange)
        {
            creature.State = CreatureState.Attacking;
            return;
        }

        if (now - creature.LastMoveAt < creature.Definition.MoveCooldown)
        {
            return;
        }

        Direction moveDir = GetDirectionToward(creature.Position, target.Position);
        if (!TryMoveCreature(creature, moveDir, now, events))
        {
            Direction altDir = GetAlternateDirection(creature.Position, target.Position);
            TryMoveCreature(creature, altDir, now, events);
        }
    }

    private void ProcessAttacking(
        CreatureInstance creature,
        IReadOnlyList<WorldPlayer> players,
        DateTimeOffset now,
        List<GameEvent> events)
    {
        WorldPlayer? target = FindTargetPlayer(creature, players);

        if (target is null || !target.IsAlive)
        {
            creature.State = CreatureState.Returning;
            creature.TargetPlayerId = null;
            return;
        }

        int distanceToTarget = ChebyshevDistance(creature.Position, target.Position);

        if (distanceToTarget > creature.Definition.AttackRange)
        {
            creature.State = CreatureState.Chasing;
            return;
        }

        if (now - creature.LastAttackAt < creature.Definition.AttackCooldown)
        {
            return;
        }

        creature.LastAttackAt = now;

        int damage = CombatFormula.CalculateDamage(creature.Definition.Attack, target.Defense, _random);
        int remainingHealth = target.Health - damage;
        bool killed = remainingHealth <= 0;

        events.Add(new PlayerDamagedGameEvent(
            target.PlayerId,
            creature.Id,
            damage,
            Math.Max(0, remainingHealth),
            target.MaxHealth));

        if (killed)
        {
            events.Add(new PlayerDefeatedGameEvent(target.PlayerId, creature.Id));
            creature.State = CreatureState.Returning;
            creature.TargetPlayerId = null;
        }
    }

    private void ProcessReturning(
        CreatureInstance creature,
        WorldPlayer? nearestPlayer,
        DateTimeOffset now,
        List<GameEvent> events)
    {
        if (nearestPlayer is not null && ChebyshevDistance(creature.Position, creature.SpawnPosition) <= creature.Definition.DetectRange)
        {
            creature.State = CreatureState.Chasing;
            creature.TargetPlayerId = nearestPlayer.PlayerId;
            return;
        }

        if (creature.Position == creature.SpawnPosition)
        {
            creature.State = CreatureState.Idle;
            return;
        }

        if (now - creature.LastMoveAt < creature.Definition.MoveCooldown)
        {
            return;
        }

        Direction moveDir = GetDirectionToward(creature.Position, creature.SpawnPosition);
        if (!TryMoveCreature(creature, moveDir, now, events))
        {
            Direction altDir = GetAlternateDirection(creature.Position, creature.SpawnPosition);
            if (!TryMoveCreature(creature, altDir, now, events))
            {
                creature.State = CreatureState.Idle;
            }
        }
    }

    private bool TryMoveCreature(CreatureInstance creature, Direction direction, DateTimeOffset now, List<GameEvent> events)
    {
        (int deltaX, int deltaY) = direction.GetDelta();
        Position target = Position.Offset(creature.Position, deltaX, deltaY);

        if (!_map.IsWalkable(target.X, target.Y))
        {
            return false;
        }

        creature.Position = target;
        creature.Direction = direction;
        creature.LastMoveAt = now;

        events.Add(new CreatureMovedGameEvent(creature.Id, target.X, target.Y, direction.ToString()));
        return true;
    }

    private WorldPlayer? FindNearestAlivePlayer(CreatureInstance creature, IReadOnlyList<WorldPlayer> players, int maxRange)
    {
        WorldPlayer? nearest = null;
        int minDist = int.MaxValue;

        foreach (WorldPlayer player in players)
        {
            if (!player.IsAlive)
            {
                continue;
            }

            int dist = ChebyshevDistance(creature.Position, player.Position);
            if (dist <= maxRange && dist < minDist)
            {
                nearest = player;
                minDist = dist;
            }
        }

        return nearest;
    }

    private WorldPlayer? FindTargetPlayer(CreatureInstance creature, IReadOnlyList<WorldPlayer> players)
    {
        if (creature.TargetPlayerId is null)
        {
            return null;
        }

        return players.FirstOrDefault(p => p.PlayerId == creature.TargetPlayerId && p.IsAlive);
    }

    private static int ChebyshevDistance(Position a, Position b)
    {
        return Math.Max(Math.Abs(a.X - b.X), Math.Abs(a.Y - b.Y));
    }

    private Direction GetRandomDirection()
    {
        return _random.Next(0, 4) switch
        {
            0 => Direction.North,
            1 => Direction.South,
            2 => Direction.East,
            _ => Direction.West,
        };
    }

    private static Direction GetDirectionToward(Position from, Position to)
    {
        int dx = to.X - from.X;
        int dy = to.Y - from.Y;

        if (Math.Abs(dx) >= Math.Abs(dy))
        {
            return dx > 0 ? Direction.East : Direction.West;
        }
        return dy > 0 ? Direction.South : Direction.North;
    }

    private static Direction GetAlternateDirection(Position from, Position to)
    {
        int dx = to.X - from.X;
        int dy = to.Y - from.Y;

        if (Math.Abs(dx) >= Math.Abs(dy))
        {
            return dy > 0 ? Direction.South : (dy < 0 ? Direction.North : Direction.East);
        }
        return dx > 0 ? Direction.East : (dx < 0 ? Direction.West : Direction.North);
    }
}
