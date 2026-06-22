using ProjectRook.Domain;

namespace ProjectRook.Game;

public sealed record PlayerAttackOutcome(
    AttackResult Attack,
    Corpse? CreatedCorpse);

public sealed class GameWorld
{
    private readonly CreatureManager _creatureManager;
    private readonly CorpseManager _corpseManager;
    private readonly LootGenerator _lootGenerator;
    private readonly IRandom _random;
    private readonly IClock _clock;
    private readonly object _lock = new();

    public GameWorld(
        CreatureManager creatureManager,
        CorpseManager corpseManager,
        LootGenerator lootGenerator,
        IRandom random,
        IClock clock)
    {
        _creatureManager = creatureManager;
        _corpseManager = corpseManager;
        _lootGenerator = lootGenerator;
        _random = random;
        _clock = clock;
    }

    public IReadOnlyList<CreatureInstance> Creatures => _creatureManager.Creatures;

    public CreatureInstance? GetCreature(string creatureId)
    {
        return _creatureManager.GetCreature(creatureId);
    }

    public IReadOnlyList<CreatureInstance> GetCreaturesInRange(Position source, int radius)
    {
        return _creatureManager.GetCreaturesInRange(source, radius);
    }

    public Corpse? GetCorpse(string corpseId)
    {
        return _corpseManager.GetCorpse(corpseId);
    }

    public IReadOnlyList<Corpse> GetCorpsesInRange(Position source, int radius)
    {
        return _corpseManager.GetCorpsesInRange(source, radius);
    }

    public PlayerAttackOutcome PlayerAttack(WorldPlayer attacker, string creatureId)
    {
        AttackResult result = _creatureManager.PlayerAttack(attacker, creatureId);

        if (!result.IsSuccess || !result.CreatureKilled)
        {
            return new PlayerAttackOutcome(result, null);
        }

        CreatureInstance? creature = _creatureManager.GetCreature(creatureId);
        if (creature is null)
        {
            return new PlayerAttackOutcome(result, null);
        }

        IReadOnlyList<LootItem> loot = _lootGenerator.Generate(
            creature.Definition.LootTableId, creature.Definition.Level, _random);
        Corpse corpse = _corpseManager.CreateCorpse(
            creature.Position,
            loot,
            attacker.PlayerId,
            creature.Definition.Name);

        return new PlayerAttackOutcome(result, corpse);
    }

    public CorpsePickupResult PickUpFromCorpse(string corpseId, int slotIndex, Inventory destination)
    {
        return _corpseManager.TryPickUpItem(corpseId, slotIndex, destination);
    }

    public IReadOnlyList<GameEvent> Tick(IReadOnlyList<WorldPlayer> players)
    {
        return _creatureManager.Tick(players);
    }
}
