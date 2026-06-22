using Microsoft.AspNetCore.SignalR;
using ProjectRook.Api.Contracts;
using ProjectRook.Api.Hubs;
using ProjectRook.Api.Sessions;
using ProjectRook.Domain;
using ProjectRook.Game;
using ProjectRook.Game.Npcs;
using ProjectRook.Game.Progression;
using ProjectRook.Game.Skills;

namespace ProjectRook.Api.GameLoop;

public sealed class GameLoopService : BackgroundService
{
    private readonly IServiceProvider _serviceProvider;
    private readonly ILogger<GameLoopService> _logger;
    private readonly TimeSpan _tickInterval = TimeSpan.FromMilliseconds(200);

    public GameLoopService(IServiceProvider serviceProvider, ILogger<GameLoopService> logger)
    {
        _serviceProvider = serviceProvider;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("Game loop started. Tick interval: {Interval}ms", _tickInterval.TotalMilliseconds);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using IServiceScope scope = _serviceProvider.CreateScope();
                ProcessTick(scope.ServiceProvider);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error during game loop tick.");
            }

            try
            {
                await Task.Delay(_tickInterval, stoppingToken);
            }
            catch (TaskCanceledException)
            {
                break;
            }
        }

        _logger.LogInformation("Game loop stopped.");
    }

    private static void ProcessTick(IServiceProvider sp)
    {
        GameWorld gameWorld = sp.GetRequiredService<GameWorld>();
        SessionStore sessionStore = sp.GetRequiredService<SessionStore>();
        IClock clock = sp.GetRequiredService<IClock>();
        IHubContext<GameHub> hubContext = sp.GetRequiredService<IHubContext<GameHub>>();
        GameMap map = sp.GetRequiredService<GameMap>();
        int interestRadius = sp.GetRequiredService<GameHubOptions>().InterestRadius;
        var itemDefinitions = sp.GetRequiredService<Dictionary<string, ItemDefinition>>();
        NpcManager npcManager = sp.GetRequiredService<NpcManager>();

        List<WorldPlayer> players = BuildWorldPlayers(sessionStore);
        IReadOnlyList<GameEvent> events = gameWorld.Tick(players);

        bool invincible = sp.GetRequiredService<GameHubOptions>().Invincible;
        ApplyEvents(events, sessionStore, map, gameWorld, hubContext, interestRadius, invincible);
        UpdateCreatureVisibility(sessionStore, gameWorld, hubContext, interestRadius);
        UpdateCorpseVisibility(sessionStore, gameWorld, hubContext, interestRadius, itemDefinitions);
        UpdateNpcVisibility(sessionStore, npcManager, hubContext, interestRadius);
    }

    private static List<WorldPlayer> BuildWorldPlayers(SessionStore sessionStore)
    {
        var players = new List<WorldPlayer>();
        foreach (GuestSession session in sessionStore.GetAll())
        {
            players.Add(new WorldPlayer(
                session.PlayerId,
                session.Position,
                session.Health,
                session.MaxHealth,
                session.Attack,
                session.Defense,
                session.IsAlive,
                session.LastAttackAt,
                session.MaxCarryWeight,
                session.Skills));
        }
        return players;
    }

    private static void ApplyEvents(
        IReadOnlyList<GameEvent> events,
        SessionStore sessionStore,
        GameMap map,
        GameWorld gameWorld,
        IHubContext<GameHub> hubContext,
        int interestRadius,
        bool invincible)
    {
        foreach (GameEvent evt in events)
        {
            switch (evt)
            {
                case CreatureMovedGameEvent e:
                    SendToNearby(hubContext, sessionStore, new Position(e.X, e.Y), interestRadius,
                        "CreatureMoved", new CreatureMovedEvent(e.CreatureId, e.X, e.Y, e.Direction));
                    break;

                case CreatureDamagedGameEvent e:
                    CreatureInstance? damagedCreature = gameWorld.GetCreature(e.CreatureId);
                    if (damagedCreature is not null)
                    {
                        SendToNearby(hubContext, sessionStore, damagedCreature.Position, interestRadius,
                            "CreatureDamaged", new CreatureDamagedEvent(e.CreatureId, e.Damage, e.RemainingHealth));
                    }
                    break;

                case CreatureDiedGameEvent e:
                    CreatureInstance? deadCreature = gameWorld.GetCreature(e.CreatureId);
                    Position deathPos = deadCreature?.Position ?? new Position(0, 0);
                    SendToNearby(hubContext, sessionStore, deathPos, interestRadius,
                        "CreatureDied", new CreatureDiedEvent(e.CreatureId, e.KillerPlayerId));
                    break;

                case CreatureRespawnedGameEvent e:
                    CreatureInstance? respawnedCreature = gameWorld.GetCreature(e.CreatureId);
                    if (respawnedCreature is null)
                    {
                        break;
                    }
                    SendToNearby(hubContext, sessionStore, new Position(e.X, e.Y), interestRadius,
                        "CreatureRespawned", new CreatureRespawnedEvent(
                            respawnedCreature.Id,
                            respawnedCreature.Definition.Id,
                            respawnedCreature.Definition.Name,
                            e.X,
                            e.Y,
                            respawnedCreature.Health,
                            respawnedCreature.Definition.MaxHealth,
                            respawnedCreature.Direction.ToString()));
                    break;

                case PlayerDamagedGameEvent e when invincible:
                    // Debug:Invincible=true. Echo a zero-damage event so the client
                    // knows the hit landed without changing health.
                    SendPlayerNoDamageEcho(sessionStore, hubContext, e);
                    break;

                case PlayerDamagedGameEvent e:
                    ApplyPlayerDamage(sessionStore, hubContext, e, interestRadius);
                    break;

                case PlayerDefeatedGameEvent e when invincible:
                    // Never reach here in practice because damage is zeroed above,
                    // but guard the defeat flow too in case a future event bypasses
                    // PlayerDamagedGameEvent.
                    break;

                case PlayerDefeatedGameEvent e:
                    ApplyPlayerDefeat(sessionStore, gameWorld, map, hubContext, e, interestRadius);
                    break;
            }
        }
    }

    private static void SendPlayerNoDamageEcho(
        SessionStore sessionStore,
        IHubContext<GameHub> hubContext,
        PlayerDamagedGameEvent e)
    {
        string? connectionId = sessionStore.GetConnectionId(e.PlayerId);
        if (connectionId is null)
        {
            return;
        }

        if (sessionStore.TryGet(connectionId, out GuestSession? session) && session is not null)
        {
            sessionStore.MarkDirty(connectionId);
        }

        hubContext.Clients.Client(connectionId).SendAsync("PlayerDamaged",
            new PlayerDamagedEvent(0, e.RemainingHealth, e.MaxHealth));
    }

    private static void ApplyPlayerDamage(
        SessionStore sessionStore,
        IHubContext<GameHub> hubContext,
        PlayerDamagedGameEvent e,
        int interestRadius)
    {
        string? connectionId = sessionStore.GetConnectionId(e.PlayerId);
        if (connectionId is null)
        {
            return;
        }

        if (sessionStore.TryGet(connectionId, out GuestSession? session) && session is not null)
        {
            session.Health = e.RemainingHealth;
            sessionStore.MarkDirty(connectionId);

            ItemStack? offHand = session.Inventory.GetEquipment(EquipmentSlot.OffHand);
            if (offHand is not null)
            {
                SkillProgressDelta shielding = SkillService.ApplyProgress(
                    session.Skills,
                    SkillType.Shielding,
                    SkillService.ShieldingProgressOnBlock);
                if (shielding.Changed)
                {
                    sessionStore.MarkDirty(connectionId);
                    hubContext.Clients.Client(connectionId).SendAsync("SkillProgress",
                        new SkillProgressEvent(
                            shielding.Skill.ToString(),
                            shielding.Progress,
                            shielding.Level,
                            shielding.LevelsGained));
                }
            }
        }

        hubContext.Clients.Client(connectionId).SendAsync("PlayerDamaged",
            new PlayerDamagedEvent(e.Damage, e.RemainingHealth, e.MaxHealth));
    }

    private static void ApplyPlayerDefeat(
        SessionStore sessionStore,
        GameWorld gameWorld,
        GameMap map,
        IHubContext<GameHub> hubContext,
        PlayerDefeatedGameEvent e,
        int interestRadius)
    {
        string? connectionId = sessionStore.GetConnectionId(e.PlayerId);
        if (connectionId is null)
        {
            return;
        }

        if (sessionStore.TryGet(connectionId, out GuestSession? session) && session is not null)
        {
            Position oldPos = session.Position;
            int creatureLevel = 1;
            CreatureInstance? killer = gameWorld.GetCreature(e.CreatureId);
            if (killer is not null)
            {
                creatureLevel = killer.Definition.Level;
            }

            DeathPenaltyResult penalty = session.ApplyDeathPenalty(creatureLevel);

            session.ResetToSpawn(map.SpawnPosition);
            session.VisibleCreatureIds.Clear();
            session.VisibleCorpseIds.Clear();
            sessionStore.MarkDirty(connectionId);

            hubContext.Clients.Client(connectionId).SendAsync("PlayerDefeated", new PlayerDefeatedEvent());
            hubContext.Clients.Client(connectionId).SendAsync("PlayerHealthChanged",
                new PlayerHealthChangedEvent(session.Health, session.MaxHealth));
            hubContext.Clients.Client(connectionId).SendAsync("PlayerMoved",
                new PlayerMovedEvent(session.PlayerId, session.Position.X, session.Position.Y, session.Direction.ToString()));

            if (penalty.PenaltyApplied || penalty.OldLevel != penalty.NewLevel)
            {
                int totalForLevel = ExperienceTable.RequiredExperienceFor(session.Level);
                hubContext.Clients.Client(connectionId).SendAsync("ExperienceGained",
                    new ExperienceGainedEvent(0, session.Experience, session.Level, totalForLevel));
                hubContext.Clients.Client(connectionId).SendAsync("DeathPenalty",
                    new DeathPenaltyEvent(
                        penalty.XpLost,
                        penalty.XpRemaining,
                        penalty.NewLevel,
                        penalty.LevelDropped,
                        penalty.Summary));
            }

            SendToNearbyExcept(hubContext, sessionStore, oldPos, interestRadius, connectionId,
                "PlayerLeft", new PlayerLeftEvent(e.PlayerId));

            SendToNearbyExcept(hubContext, sessionStore, session.Position, interestRadius, connectionId,
                "PlayerEntered", new PlayerEnteredEvent(
                    session.PlayerId, session.DisplayName, session.ColorHex,
                    session.Position.X, session.Position.Y, session.Direction.ToString()));
        }
    }

    private static void UpdateCreatureVisibility(
        SessionStore sessionStore,
        GameWorld gameWorld,
        IHubContext<GameHub> hubContext,
        int interestRadius)
    {
        foreach (var (connId, session) in sessionStore.GetAllWithConnectionIds())
        {
            IReadOnlyList<CreatureInstance> visible = gameWorld.GetCreaturesInRange(session.Position, interestRadius);
            var visibleIds = new HashSet<string>(visible.Select(c => c.Id));

            var noLongerVisible = session.VisibleCreatureIds.Except(visibleIds).ToList();
            var newlyVisible = visibleIds.Except(session.VisibleCreatureIds).ToList();

            foreach (string creatureId in noLongerVisible)
            {
                hubContext.Clients.Client(connId).SendAsync("CreatureLeft", new CreatureLeftEvent(creatureId));
            }

            foreach (CreatureInstance creature in visible.Where(c => newlyVisible.Contains(c.Id)))
            {
                hubContext.Clients.Client(connId).SendAsync("CreatureEntered", new CreatureEnteredEvent(
                    creature.Id, creature.Definition.Id, creature.Definition.Name,
                    creature.Position.X, creature.Position.Y,
                    creature.Health, creature.Definition.MaxHealth,
                    creature.Direction.ToString()));
            }

            session.VisibleCreatureIds = visibleIds;
        }
    }

    private static void UpdateCorpseVisibility(
        SessionStore sessionStore,
        GameWorld gameWorld,
        IHubContext<GameHub> hubContext,
        int interestRadius,
        IReadOnlyDictionary<string, ItemDefinition> itemDefinitions)
    {
        foreach (var (connId, session) in sessionStore.GetAllWithConnectionIds())
        {
            IReadOnlyList<Corpse> visibleCorpses = gameWorld.GetCorpsesInRange(session.Position, interestRadius);
            var visibleCorpseIds = new HashSet<string>(visibleCorpses.Select(c => c.Id));

            var noLongerVisible = session.VisibleCorpseIds.Except(visibleCorpseIds).ToList();
            var newlyVisible = visibleCorpseIds.Except(session.VisibleCorpseIds).ToList();

            foreach (string corpseId in noLongerVisible)
            {
                hubContext.Clients.Client(connId).SendAsync("CorpseRemoved", new CorpseRemovedEvent(corpseId));
            }

            foreach (Corpse corpse in visibleCorpses.Where(c => newlyVisible.Contains(c.Id)))
            {
                CorpseItemInfo[] items = BuildCorpseItemInfos(corpse, itemDefinitions);
                hubContext.Clients.Client(connId).SendAsync("CorpseCreated", new CorpseCreatedEvent(
                    corpse.Id, corpse.Position.X, corpse.Position.Y, corpse.CreatureName, items));
            }

            session.VisibleCorpseIds = visibleCorpseIds;
        }
    }

    private static CorpseItemInfo[] BuildCorpseItemInfos(
        Corpse corpse,
        IReadOnlyDictionary<string, ItemDefinition> itemDefinitions)
    {
        var items = new List<CorpseItemInfo>();
        var slots = corpse.Items.GetAllSlots();
        for (int i = 0; i < slots.Count; i++)
        {
            if (slots[i] is not null)
            {
                ItemStack stack = slots[i]!;
                string name = itemDefinitions.TryGetValue(stack.ItemId, out ItemDefinition? def)
                    ? def.Name : stack.ItemId;
                items.Add(new CorpseItemInfo(stack.ItemId, name, stack.Quantity, i));
            }
        }
        return items.ToArray();
    }

    private static void UpdateNpcVisibility(
        SessionStore sessionStore,
        NpcManager npcManager,
        IHubContext<GameHub> hubContext,
        int interestRadius)
    {
        foreach (var (connId, session) in sessionStore.GetAllWithConnectionIds())
        {
            IReadOnlyList<NpcInstance> visible = npcManager.GetInRange(session.Position, interestRadius);
            var visibleIds = new HashSet<string>(visible.Select(n => n.Id));

            var noLongerVisible = session.VisibleNpcIds.Except(visibleIds).ToList();
            var newlyVisible = visibleIds.Except(session.VisibleNpcIds).ToList();

            foreach (string npcId in noLongerVisible)
            {
                hubContext.Clients.Client(connId).SendAsync("NpcLeft", new NpcLeftEvent(npcId));
            }

            foreach (NpcInstance npc in visible.Where(n => newlyVisible.Contains(n.Id)))
            {
                hubContext.Clients.Client(connId).SendAsync("NpcEntered", new NpcEnteredEvent(
                    npc.Id, npc.Definition.Name, npc.Definition.Color,
                    npc.Position.X, npc.Position.Y));
            }

            session.VisibleNpcIds = visibleIds;
        }
    }

    private static void SendToNearby(
        IHubContext<GameHub> hubContext,
        SessionStore sessionStore,
        Position position,
        int radius,
        string method,
        object arg)
    {
        List<string> ids = GetNearbyConnectionIds(sessionStore, position, radius);
        if (ids.Count > 0)
        {
            hubContext.Clients.Clients(ids).SendAsync(method, arg);
        }
    }

    private static void SendToNearbyExcept(
        IHubContext<GameHub> hubContext,
        SessionStore sessionStore,
        Position position,
        int radius,
        string excludeConnectionId,
        string method,
        object arg)
    {
        List<string> ids = GetNearbyConnectionIds(sessionStore, position, radius);
        ids.Remove(excludeConnectionId);
        if (ids.Count > 0)
        {
            hubContext.Clients.Clients(ids).SendAsync(method, arg);
        }
    }

    private static List<string> GetNearbyConnectionIds(SessionStore sessionStore, Position source, int radius)
    {
        List<string> ids = new();
        foreach (var (connId, session) in sessionStore.GetAllWithConnectionIds())
        {
            if (InterestArea.IsInRange(source, session.Position, radius))
            {
                ids.Add(connId);
            }
        }
        return ids;
    }
}
