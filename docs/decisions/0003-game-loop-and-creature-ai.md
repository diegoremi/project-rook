# ADR 0003 — Game loop and creature AI architecture

## Context

FASE 3 requires creatures that wander, detect players, chase, attack, return to spawn,
die, and respawn. The server must own all combat state. The game loop must not access the
database per tick or depend on SignalR directly. We need a model for running the
simulation and publishing events to clients.

## Decision

Use a **BackgroundService game loop with in-memory creature state and event-based
publishing**.

- `GameLoopService` is a .NET `BackgroundService` that runs at 200ms intervals.
- Each tick:
  1. Build a snapshot of all players from `SessionStore`.
  2. Call `GameWorld.Tick(players)` which delegates to `CreatureManager.Tick(players)`.
  3. `CreatureManager` processes each creature's AI state machine and returns a list of
     `GameEvent` records.
  4. `GameLoopService` maps each `GameEvent` to a SignalR client call, filtered by
     interest area.
  5. Update creature visibility for each session (enter/leave events).
- `CreatureManager` and `CreatureInstance` are pure in-memory state with no SignalR or
  database dependencies.
- `CreatureManager` uses `IClock` for time and `IRandom` for AI randomness, both injected
  for testability.
- `CreatureDefinition` and spawn entries are loaded from JSON files at startup and
  validated.

### AI state machine

```
Idle → Wandering (random chance, cooldown)
Idle → Chasing (player in detectRange)
Wandering → Chasing (player in detectRange)
Wandering → Returning (too far from spawn)
Chasing → Attacking (player in attackRange)
Chasing → Returning (player too far / chaseRange exceeded)
Attacking → Chasing (player moved out of attackRange)
Attacking → Returning (player killed)
Returning → Idle (at spawn position)
Returning → Chasing (player detected again)
Dead → Idle (after respawn delay)
```

## Consequences

- The game loop is isolated from SignalR (uses `IHubContext<GameHub>` as an adapter).
- Creature state is testable without a web server (pure C# classes with injected clock
  and random).
- Each tick is O(creatures × players) for detection + O(events × players) for publishing.
  Acceptable for 20 players and 100 creatures.
- Player health and experience are stored on `GuestSession` (in-memory). This will be
  replaced by persistent storage in FASE 5.
- Creature positions are not persisted — they reset to spawn positions on server restart.
  This is acceptable for the MVP per PRD §23.
- The 200ms tick interval provides responsive creature movement (creatures have their own
  per-definition move cooldown, e.g. 500ms) while keeping server load low.

## Alternatives considered

1. **Per-request AI processing** — process creature AI only when a player sends a command.
   Reduces constant server load but makes creatures feel unresponsive and停滞 when no
   players are nearby. Also complicates respawn timing.

2. **Reactive/Event-driven without a loop** — use timers per creature. More complex to
   coordinate and test. Doesn't naturally support per-tick bounded work.

3. **SignalR hub-based loop** — run the loop inside the hub. Violates separation of
   concerns (AGENTS.md §5.2) and makes testing harder.
