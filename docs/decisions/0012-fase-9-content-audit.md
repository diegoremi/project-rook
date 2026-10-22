# 0012 — FASE 9 content audit: prerequisites and reachable item sources

## Status

Accepted. Implemented on top of FASE 9.2.

## Context

A player reported that the **Spider's Web** quest asks for spider silk but no
spiders are visible on the map. The spider spawns are in the Old Cellars
(`content/spawns/old-cellars-spawns.json`), which sit behind a locked door. The
door is unlocked by completing the **Cellar Infestation** quest, but neither
the NPC dialog nor the Quest Log told the player that.

A content audit found three classes of the same bug across the FASE 9 quest
line:

1. **Locked, unannounced gating.** `rat-catcher` and `spider-web` both gate
   behind `old-cellar-door` with no in-game hint.
2. **Unreachable item sources.** The `warden-seal` quest required a `bog-reed`
   from `bog-hag` in the Sunken Ruins, but `ruins-door` is locked until
   `warden-seal` is complete. The Sunken Ruins are unreachable.
3. **No content validation.** The existing `HavenreachContentTests` checked
   that every reference pointed at a known definition, but did not check
   reachability, cycles, or the relationship between item sources and the
   doors that gate them.

The Harbor Keeper, Hunter, and Sage NPCs also had dialog trees hard-coded to
a single quest each, so even when a player opened the dialog after accepting
a different quest, the NPC replied with the wrong quest text. The Sage had
no `accept` / `progress` / `deliver` / `quests` keywords at all.

## Decision

Add a **prerequisite** concept to the quest model. A prerequisite is a typed
reference to either a door (must be unlocked) or another quest (must be
completed), with a human-readable reason that the engine surfaces back to
the player when the gate is not met.

### Schema

`QuestDefinition` gains an optional `prerequisites` array:

```json
{
  "id": "spider-web",
  "prerequisites": [
    {
      "type": "Door",
      "doorId": "old-cellar-door",
      "reason": "The Old Cellars are sealed. Clear the Cellar Infestation to open them."
    }
  ]
}
```

The loader validates:

- `prerequisites[].type` is `Door` or `Quest`
- `prerequisites[].targetId` (the door or quest) exists in the catalog
- `prerequisites[].reason` is non-empty
- A quest cannot list itself as a prerequisite

### Engine

`QuestService.Accept` calls a new `HasUnmetPrerequisites` before transitioning
the quest to `InProgress`. If any prerequisite is not met, `Accept` returns
`null` and the hub sends a `QuestRejectedEvent` carrying the first unmet
`reason`. `BuildAvailableQuestInfos` decorates each `QuestInfo` in the
Available tab with a `Locked` flag and `LockedReason` string.

`DoorManager` now implements `IDoorStateProvider` so the quest engine can
ask about door state without taking a dependency on the door manager
directly. The `DialogueEngine` also checks prerequisites when a player types
`accept` (with or without a quest id) and returns the reason in the dialog
text instead of advancing the state.

### Content

Six quest files change:

- `spider-web.json`, `rat-catcher.json` — require `old-cellar-door`
- `wolf-hunt.json`, `bear-skin.json`, `lost-pickaxe.json` — declare
  `mine-door` explicitly (it is initially open in development but the
  explicit prerequisite documents the gate)
- `warden-seal.json` — drops the `bog-reed` objective. The quest now
  requires only mine drops (`troll-tooth` × 1 and `skeleton-bone` × 3) and
  rewards the `warden-letter`, which is exactly the gate that opens
  `ruins-door`. The Sunken Ruins become reachable the moment the quest
  completes, and `final-passage` already runs inside them.
- `final-passage.json` — adds a Quest prerequisite pointing at
  `warden-seal` so the Sage's quest is correctly gated.

NPC dialogs are updated to match the new objectives:

- The Island Warden no longer mentions the bog reed.
- The Sage gains `accept`, `progress`, `deliver`, and `quests` keywords so
  the player can drive the final passage through dialog.

### Reachability test

`HavenreachContentTests` gains a graph-walk test,
`Every_quest_objective_item_source_is_reachable_from_spawn`. The test
performs a BFS over the prerequisite graph (Doors and Quests) starting from
each quest, collects every door the player can pass through, and checks
that the source creature for every CollectItem objective is in a region
gated by a door the player can open. If a quest's item is unreachable the
test fails with a precise message.

A second test, `No_door_unlock_cycle_exists`, walks the door unlock graph
in reverse to ensure no quest depends (directly or transitively) on a
door it itself unlocks.

## Consequences

- Players can no longer accept a quest whose item sources are behind a
  door they cannot open, and they can no longer ignore a door to reach
  one. The `Available` tab shows the locked reason in plain language.
- The Quest Log's `Active` / `Available` split (added in FASE 9.2) gains
  a third visual state: locked, with a 🔒 badge and a reason line. The
  `[Accept]` button is disabled in that state.
- The quest JSON files become slightly larger, but the schema is
  self-documenting: a content author who reads `spider-web.json` sees the
  reason the quest is gated and what unblocks it.
- Adding more door-gated areas in future content follows the same
  recipe: add a `Door` prerequisite, write a reason, and the engine does
  the rest.
- The Warden-Seal narrative changes: the letter is earned from mine
  evidence first, and the Sunken Ruins are framed as the final
  destination behind the letter, not a region the player has to reach
  before they can prove themselves. The Sunken Ruins is now reachable
  on a single play-through.

## Test additions

- `QuestServiceTests` — 6 new tests for prerequisite accept/reject and
  reason resolution.
- `DialogueEngineTests` — 2 new tests for the `accept` keyword under
  locked and unlocked prerequisites.
- `HavenreachContentTests` — 5 new tests (prerequisites reference
  known doors/quests, prerequisites have non-empty reason, no
  self-reference, no door unlock cycle, every item source is reachable).

At the time of this decision: 418 unit tests + 4 integration tests + 47 client
tests, up from 405 + 4 + 47 before this change.

Repository verification snapshot (2026-06-22): 471 unit tests + 5 integration
tests + 121 client tests. These counts include subsequent FASE 9 work,
including the persisted bank and UI coverage.
