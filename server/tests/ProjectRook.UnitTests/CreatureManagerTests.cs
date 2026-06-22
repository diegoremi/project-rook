using FluentAssertions;
using ProjectRook.Domain;
using ProjectRook.Game;
using ProjectRook.Game.Skills;
using Xunit;

namespace ProjectRook.UnitTests;

public class CreatureManagerTests
{
    private static readonly CreatureDefinition CaveBeetle = new(
        Id: "cave-beetle",
        Name: "Cave Beetle",
        Level: 1,
        MaxHealth: 30,
        Attack: 8,
        Defense: 3,
        AttackRange: 1,
        AttackCooldownMs: 1000,
        MoveCooldownMs: 100,
        DetectRange: 4,
        ChaseRange: 8,
        ExperienceReward: 15,
        RespawnMs: 2000,
        LootTableId: null);

    private static GameMap CreateSmallMap(int width = 20, int height = 15)
    {
        var solid = new bool[width, height];
        return new GameMap(width, height, solid, new Position(10, 8));
    }

    private static WorldPlayer CreatePlayer(string id, int x, int y, int health = 100, int attack = 10, int defense = 5)
    {
        return new WorldPlayer(id, new Position(x, y), health, 100, attack, defense, true, DateTimeOffset.MinValue, 100, new CharacterSkills());
    }

    private static CreatureManager CreateManager(IClock? clock = null, IRandom? random = null, GameMap? map = null)
    {
        var defs = new Dictionary<string, CreatureDefinition> { ["cave-beetle"] = CaveBeetle };
        return new CreatureManager(
            defs,
            clock ?? new FakeClock(),
            random ?? new FakeRandom(0, 0, 0, 0, 0, 0, 0, 0),
            map ?? CreateSmallMap());
    }

    // --- Spawn tests ---

    [Fact]
    public void Spawn_AddsCreatureAtSpawnPosition()
    {
        CreatureManager manager = CreateManager();
        manager.Spawn("cave-beetle", new Position(5, 5));

        manager.Creatures.Should().HaveCount(1);
        CreatureInstance creature = manager.Creatures[0];
        creature.Position.Should().Be(new Position(5, 5));
        creature.Health.Should().Be(CaveBeetle.MaxHealth);
        creature.State.Should().Be(CreatureState.Idle);
        creature.IsAlive.Should().BeTrue();
    }

    [Fact]
    public void Spawn_UnknownDefinition_Throws()
    {
        CreatureManager manager = CreateManager();
        Action act = () => manager.Spawn("unknown", new Position(5, 5));
        act.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void Spawn_OnSolidTile_Throws()
    {
        var solid = new bool[20, 15];
        solid[5, 5] = true;
        var map = new GameMap(20, 15, solid, new Position(10, 8));
        CreatureManager manager = CreateManager(map: map);

        Action act = () => manager.Spawn("cave-beetle", new Position(5, 5));
        act.Should().Throw<ArgumentException>();
    }

    // --- Player attack tests ---

    [Fact]
    public void PlayerAttack_ValidHit_DealsDamage()
    {
        CreatureManager manager = CreateManager();
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        WorldPlayer player = CreatePlayer("p1", 5, 6);

        AttackResult result = manager.PlayerAttack(player, creature.Id);

        result.IsSuccess.Should().BeTrue();
        result.Damage.Should().BeGreaterThan(0);
        result.CreatureRemainingHealth.Should().Be(creature.Health);
        result.CreatureKilled.Should().BeFalse();
    }

    [Fact]
    public void PlayerAttack_NonexistentCreature_Fails()
    {
        CreatureManager manager = CreateManager();
        WorldPlayer player = CreatePlayer("p1", 5, 5);

        AttackResult result = manager.PlayerAttack(player, "no-such-creature");

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Contain("does not exist");
    }

    [Fact]
    public void PlayerAttack_DeadCreature_Fails()
    {
        CreatureManager manager = CreateManager();
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.Health = 0;
        creature.State = CreatureState.Dead;

        WorldPlayer player = CreatePlayer("p1", 5, 5);
        AttackResult result = manager.PlayerAttack(player, creature.Id);

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Contain("already dead");
    }

    [Fact]
    public void PlayerAttack_OutOfRange_Fails()
    {
        CreatureManager manager = CreateManager();
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];

        WorldPlayer player = CreatePlayer("p1", 5, 8);
        AttackResult result = manager.PlayerAttack(player, creature.Id);

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Contain("out of range");
    }

    [Fact]
    public void PlayerAttack_AdjacentTile_Succeeds()
    {
        CreatureManager manager = CreateManager();
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];

        WorldPlayer player = CreatePlayer("p1", 4, 5);
        AttackResult result = manager.PlayerAttack(player, creature.Id);
        result.IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void PlayerAttack_KillsCreature_AwardsExperienceOnce()
    {
        CreatureManager manager = CreateManager();
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.Health = 1;

        WorldPlayer player = CreatePlayer("p1", 5, 5, attack: 100);
        AttackResult result = manager.PlayerAttack(player, creature.Id);

        result.IsSuccess.Should().BeTrue();
        result.CreatureKilled.Should().BeTrue();
        result.ExperienceGained.Should().Be(CaveBeetle.ExperienceReward);
        creature.IsDead.Should().BeTrue();
        creature.ExperienceAwarded.Should().BeTrue();
    }

    [Fact]
    public void PlayerAttack_AfterCreatureDead_NoExperience()
    {
        CreatureManager manager = CreateManager();
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.Health = 1;
        creature.ExperienceAwarded = true;
        creature.State = CreatureState.Dead;
        creature.DiedAt = DateTimeOffset.MinValue;

        WorldPlayer player = CreatePlayer("p1", 5, 5, attack: 100);
        AttackResult result = manager.PlayerAttack(player, creature.Id);

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Contain("already dead");
    }

    [Fact]
    public void PlayerAttack_CooldownActive_Fails()
    {
        CreatureManager manager = CreateManager();
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];

        WorldPlayer player = CreatePlayer("p1", 5, 5, attack: 100);
        player = player with { LastAttackAt = DateTimeOffset.UtcNow };

        AttackResult result = manager.PlayerAttack(player, creature.Id);

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Contain("cooldown");
    }

    [Fact]
    public void PlayerAttack_DeadPlayer_Fails()
    {
        CreatureManager manager = CreateManager();
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];

        WorldPlayer player = CreatePlayer("p1", 5, 5) with { IsAlive = false };
        AttackResult result = manager.PlayerAttack(player, creature.Id);

        result.IsSuccess.Should().BeFalse();
        result.Reason.Should().Contain("defeated");
    }

    // --- Two players attacking same creature ---

    [Fact]
    public void TwoPlayers_AttackSameCreature_BothDealDamage()
    {
        CreatureManager manager = CreateManager();
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];

        WorldPlayer p1 = CreatePlayer("p1", 4, 5, attack: 5);
        WorldPlayer p2 = CreatePlayer("p2", 6, 5, attack: 5);

        AttackResult r1 = manager.PlayerAttack(p1, creature.Id);
        AttackResult r2 = manager.PlayerAttack(p2, creature.Id);

        r1.IsSuccess.Should().BeTrue();
        r2.IsSuccess.Should().BeTrue();
        creature.Health.Should().BeLessThan(CaveBeetle.MaxHealth);
    }

    [Fact]
    public void TwoPlayers_KillSameCreature_OnlyKillerGetsExperience()
    {
        CreatureManager manager = CreateManager();
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.Health = 10;

        WorldPlayer p1 = CreatePlayer("p1", 4, 5, attack: 3);
        WorldPlayer p2 = CreatePlayer("p2", 6, 5, attack: 100);

        manager.PlayerAttack(p1, creature.Id);
        AttackResult killBlow = manager.PlayerAttack(p2, creature.Id);

        killBlow.CreatureKilled.Should().BeTrue();
        killBlow.ExperienceGained.Should().Be(CaveBeetle.ExperienceReward);
    }

    // --- AI: Detect & Chase ---

    [Fact]
    public void Tick_PlayerInDetectRange_CreatureStartsChasing()
    {
        var clock = new FakeClock();
        CreatureManager manager = CreateManager(clock: clock);
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];

        WorldPlayer player = CreatePlayer("p1", 5, 8);
        manager.Tick([player]);

        creature.State.Should().Be(CreatureState.Chasing);
        creature.TargetPlayerId.Should().Be("p1");
    }

    [Fact]
    public void Tick_PlayerOutOfRange_CreatureStaysIdle()
    {
        var clock = new FakeClock();
        CreatureManager manager = CreateManager(clock: clock, random: new FakeRandom(1));
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];

        WorldPlayer player = CreatePlayer("p1", 15, 14);
        manager.Tick([player]);

        creature.State.Should().Be(CreatureState.Idle);
    }

    // --- AI: Chase & Move ---

    [Fact]
    public void Tick_Chasing_MovesTowardPlayer()
    {
        var clock = new FakeClock();
        CreatureManager manager = CreateManager(clock: clock, random: new FakeRandom(0));
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.State = CreatureState.Chasing;
        creature.TargetPlayerId = "p1";

        WorldPlayer player = CreatePlayer("p1", 8, 5);

        clock.SetTime(TimeSpan.FromSeconds(1));
        manager.Tick([player]);

        creature.Position.X.Should().BeGreaterThan(5);
    }

    [Fact]
    public void Tick_Chasing_PlayerInAttackRange_TransitionsToAttacking()
    {
        var clock = new FakeClock();
        CreatureManager manager = CreateManager(clock: clock);
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.State = CreatureState.Chasing;
        creature.TargetPlayerId = "p1";

        WorldPlayer player = CreatePlayer("p1", 5, 6);
        manager.Tick([player]);

        creature.State.Should().Be(CreatureState.Attacking);
    }

    [Fact]
    public void Tick_Chasing_PlayerTooFar_ReturnsToSpawn()
    {
        var clock = new FakeClock();
        CreatureManager manager = CreateManager(clock: clock);
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.State = CreatureState.Chasing;
        creature.TargetPlayerId = "p1";
        creature.Position = new Position(14, 5);

        WorldPlayer player = CreatePlayer("p1", 15, 5);
        manager.Tick([player]);

        creature.State.Should().Be(CreatureState.Returning);
        creature.TargetPlayerId.Should().BeNull();
    }

    // --- AI: Attack ---

    [Fact]
    public void Tick_Attacking_DealsDamageToPlayer()
    {
        var clock = new FakeClock();
        CreatureManager manager = CreateManager(clock: clock, random: new FakeRandom(0));
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.State = CreatureState.Attacking;
        creature.TargetPlayerId = "p1";

        WorldPlayer player = CreatePlayer("p1", 5, 6);
        IReadOnlyList<GameEvent> events = manager.Tick([player]);

        events.Should().Contain(e => e is PlayerDamagedGameEvent);
        PlayerDamagedGameEvent? dmg = events.OfType<PlayerDamagedGameEvent>().FirstOrDefault();
        dmg.Should().NotBeNull();
        dmg!.Damage.Should().BeGreaterThan(0);
        dmg.PlayerId.Should().Be("p1");
    }

    [Fact]
    public void Tick_Attacking_RespectsAttackCooldown()
    {
        var clock = new FakeClock();
        CreatureManager manager = CreateManager(clock: clock, random: new FakeRandom(0));
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.State = CreatureState.Attacking;
        creature.TargetPlayerId = "p1";
        creature.LastAttackAt = clock.UtcNow;

        WorldPlayer player = CreatePlayer("p1", 5, 6);
        IReadOnlyList<GameEvent> events = manager.Tick([player]);

        events.Should().NotContain(e => e is PlayerDamagedGameEvent);
    }

    [Fact]
    public void Tick_Attacking_PlayerOutOfRange_TransitionsToChasing()
    {
        var clock = new FakeClock();
        CreatureManager manager = CreateManager(clock: clock);
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.State = CreatureState.Attacking;
        creature.TargetPlayerId = "p1";

        WorldPlayer player = CreatePlayer("p1", 5, 8);
        manager.Tick([player]);

        creature.State.Should().Be(CreatureState.Chasing);
    }

    [Fact]
    public void Tick_Attacking_KillsPlayer_CreatureReturnsToSpawn()
    {
        var clock = new FakeClock();
        CreatureManager manager = CreateManager(clock: clock, random: new FakeRandom(0));
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.State = CreatureState.Attacking;
        creature.TargetPlayerId = "p1";

        WorldPlayer player = CreatePlayer("p1", 5, 6, health: 1, defense: 0);
        IReadOnlyList<GameEvent> events = manager.Tick([player]);

        events.Should().Contain(e => e is PlayerDefeatedGameEvent);
        creature.State.Should().Be(CreatureState.Returning);
        creature.TargetPlayerId.Should().BeNull();
    }

    // --- AI: Return ---

    [Fact]
    public void Tick_Returning_AtSpawnPosition_TransitionsToIdle()
    {
        var clock = new FakeClock();
        CreatureManager manager = CreateManager(clock: clock);
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.State = CreatureState.Returning;

        manager.Tick([]);

        creature.State.Should().Be(CreatureState.Idle);
    }

    [Fact]
    public void Tick_Returning_MovesTowardSpawn()
    {
        var clock = new FakeClock();
        CreatureManager manager = CreateManager(clock: clock, random: new FakeRandom(0));
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.State = CreatureState.Returning;
        creature.Position = new Position(7, 5);

        clock.SetTime(TimeSpan.FromSeconds(1));
        manager.Tick([]);

        creature.Position.X.Should().BeLessThan(7);
    }

    // --- AI: Respawn ---

    [Fact]
    public void Tick_DeadCreature_AfterRespawnDelay_Respawns()
    {
        var clock = new FakeClock();
        CreatureManager manager = CreateManager(clock: clock);
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.State = CreatureState.Dead;
        creature.Health = 0;
        creature.DiedAt = clock.UtcNow;

        clock.Advance(TimeSpan.FromMilliseconds(2001));
        IReadOnlyList<GameEvent> events = manager.Tick([]);

        creature.State.Should().Be(CreatureState.Idle);
        creature.Health.Should().Be(CaveBeetle.MaxHealth);
        creature.ExperienceAwarded.Should().BeFalse();
        events.Should().Contain(e => e is CreatureRespawnedGameEvent);
    }

    [Fact]
    public void Tick_DeadCreature_BeforeRespawnDelay_StaysDead()
    {
        var clock = new FakeClock();
        CreatureManager manager = CreateManager(clock: clock);
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.State = CreatureState.Dead;
        creature.Health = 0;
        creature.DiedAt = clock.UtcNow;

        clock.Advance(TimeSpan.FromMilliseconds(1000));
        manager.Tick([]);

        creature.State.Should().Be(CreatureState.Dead);
    }

    // --- AI: Wander ---

    [Fact]
    public void Tick_IdleCreature_MayStartWandering()
    {
        var clock = new FakeClock();
        var random = new FakeRandom(0, 0);
        CreatureManager manager = CreateManager(clock: clock, random: random);
        manager.Spawn("cave-beetle", new Position(10, 8));
        CreatureInstance creature = manager.Creatures[0];

        clock.SetTime(TimeSpan.FromSeconds(1));
        manager.Tick([]);

        creature.State.Should().Be(CreatureState.Wandering);
    }

    // --- GetCreaturesInRange ---

    [Fact]
    public void GetCreaturesInRange_ReturnsOnlyAliveCreaturesInRadius()
    {
        CreatureManager manager = CreateManager();
        manager.Spawn("cave-beetle", new Position(5, 5));
        manager.Spawn("cave-beetle", new Position(15, 14));

        IReadOnlyList<CreatureInstance> nearby = manager.GetCreaturesInRange(new Position(5, 5), 5);
        nearby.Should().HaveCount(1);
        nearby[0].Position.Should().Be(new Position(5, 5));
    }

    [Fact]
    public void GetCreaturesInRange_ExcludesDeadCreatures()
    {
        CreatureManager manager = CreateManager();
        manager.Spawn("cave-beetle", new Position(5, 5));
        CreatureInstance creature = manager.Creatures[0];
        creature.State = CreatureState.Dead;
        creature.Health = 0;

        IReadOnlyList<CreatureInstance> nearby = manager.GetCreaturesInRange(new Position(5, 5), 5);
        nearby.Should().BeEmpty();
    }
}
