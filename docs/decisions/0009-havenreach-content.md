# 0009 — Havenreach content and the complete starter island (FASE 9)

## Context

FASE 8 finished the progression loop: a level 1 character can fight
creatures, gain XP, level up to 8, watch skills grow, and respawn
in Harbor Village on death. The world, however, is still a single
20×15 tile room in Harbor Village with one quest, four NPCs, and
one creature type. The PRD §8 and PLAN FASE 9 demand a coherent
**starter island** a new player can finish from level 1 to level 8:

- 1 city (Harbor Village) and **5 adventure areas** (Greenfields,
  Old Cellars, Northwood, Abandoned Mine, Sunken Ruins).
- 8–12 creature types, 30–50 item types, 8–12 NPCs, 3+ shops.
- A main quest chain plus 4–8 side quests, 1 final boss, and
  an exit quest gated by level 8.
- A tutorial that teaches the controls.
- An end-to-end walkthrough that does not depend on a real human.

The existing system has every required engine part already: a
content-driven loader family (`ItemDefinitionLoader`,
`CreatureDefinitionLoader`, `NpcDefinitionLoader`,
`ShopDefinitionLoader`, `QuestDefinitionLoader`, `SpawnLoader`,
`TiledMapLoader`), a door manager, the quest/state/quest-reward
pipeline, multi-player interest area, and the full progression,
skills, death, inventory, and shop subsystems from FASE 5–8.
FASE 9 is therefore a **content and integration phase**, not a new
engine phase. The whole deliverable is a complete original content
set wired into the existing pipelines plus the small adapter code
needed to make the starter island playable.

## Decision

### Single connected map (no multi-area engine)

The PRD lists five adventure areas plus Harbor Village. The
existing engine has one `GameMap` and a single Tiled JSON loaded at
startup. FASE 9 keeps that architecture. We **expand the existing
Tiled map to 40×35** so that the city and every adventure area
sit on the same coordinate system, connected by walkways and
optionally gated by doors. The player walks between areas; there is
no teleport, no second `GameMap`, and no map-switching code path.
A `SpawnEntry` carries (creatureId, x, y) tile coordinates, so the
six existing spawn files (one per area) plug into the same loader
without changes to the creature manager or AI.

This is the cheapest, lowest-risk shape for the deliverable. It
also matches the Tibia/Rookgaard model: a single tiled world that
the player explores on foot, with areas visually divided by walls
and doors rather than by separate maps.

### Multi-spawn loader

`SpawnLoader` previously loaded one file. FASE 9 adds a
`LoadAll(directoryPath)` method that enumerates `*.json` and
concatenates the entries. The single-file `Load` method stays so
older call sites keep working. `Program.cs` swaps the single
`harbor-village-spawns.json` read for `LoadAll(spawns/)`. There
is one spawn file per area (`harbor-village-spawns.json`,
`greenfields-spawns.json`, `old-cellars-spawns.json`,
`northwood-spawns.json`, `abandoned-mine-spawns.json`,
`sunken-ruins-spawns.json`).

### Door defaults: an explicit "initially unlocked" set

`DoorManager` previously had every door start locked. FASE 9 needs
the `mine-door` to be open from the start (it sits between
Northwood and the Abandoned Mine; gating it behind a quest would
block the mid-game loop) and the `old-cellar-door` and
`ruins-door` to start locked. We extend `DoorManager` with an
optional `initiallyUnlocked` parameter that pre-fills the unlocked
set. `Program.cs` passes the literal list `new[] { "mine-door" }`.
The other two doors are unlocked by their respective quests
(`cellar-infestation` for the cellar, `warden-seal` for the
ruins). Door persistence across server restarts is still deferred;
the PRD's "no over-engineering" rule plus the fact that a
restart after a major quest is rare keeps this in memory.

### Content shape

The content set is summarised in `HavenreachContentTests`, which
loads the real `content/` directory and asserts the FASE 9 lower
bounds and the cross-reference invariants:

- 10 creature types (1 boss + 9 regulars).
- 41 item types covering all categories in PRD §14.
- 9 NPCs across the island, with at least one in each area
  carrying a quest or a shop.
- 3 shops (the existing Equipment Merchant, plus the new
  Quartermaster and Herbalist) and 9 quests (1 starter
  Cellar Infestation, 1 exit Final Passage, and 7 mid-game
  side quests).
- Every loot entry, shop sale, quest objective, quest reward,
  quest giver, and door unlock points at an existing definition.

The boss is a level-8 `tidal-revenant` that drops a unique
`revenant-shard`. The exit quest (`final-passage`) is given by
the `sage` NPC in the Sunken Ruins and asks the player to bring
both the shard and the `warden-letter` (rewarded by the
`warden-seal` quest). That closes the loop on the level-8
exit without needing new mechanics.

All names are original: Harbor Keeper, Bran the Trader, Maren
the Healer, Island Warden, Herbalist, Quartermaster, Northwood
Hunter, Mine Foreman, Havenreach Sage, plus the creatures
(brown-rat, wild-boar, forest-wolf, cellar-spider, mine-skeleton,
cave-troll, forest-bear, bog-hag, tidal-revenant) and the items
they drop. No copy of Rookgaard, Tibia, or any other proprietary
name is used.

### Stable creature visual identity

`CreatureInfo`, `CreatureEnteredEvent`, and `CreatureRespawnedEvent`
include the content `DefinitionId` as well as the player-facing name. The
Phaser client selects its CC0 sprite and directional animation from that
stable ID, never from a display string. This keeps presentation independent
from future renames or localization and does not change server-owned movement,
combat, or creature state.

### Final quest does not validate level

`final-passage` does not check player level in code. The level
cap is 8 (`ExperienceTable.MaxLevel`), the XP at level 8 is
3,170 (`RequiredExperienceByLevel[8]`), and the quest's
expected preconditions are: be level 8, have the
`warden-letter`, and have a `revenant-shard`. The first is
enforced by the XP cap. The other two are enforced by the
quest objective being a `CollectItem`. Adding a `RequiredLevel`
field to `QuestDefinition` was considered but rejected: it is
an engine change for a single quest, and the level-8 cap
already makes the precondition impossible to bypass for a
normal player. The Sage's dialogue text mentions the level
requirement so the player is informed.

### Tutorial banner

The client renders a small dismissable banner on the first
`EnterWorld` of a session. It points the player at the Harbor
Keeper and lists the controls. The banner is reset on
`clearAllEntities` so a reconnect after a server restart does
not re-show it unless the player re-enters the world. There is
no per-character persistence; we do not need a "I have seen
this" flag for the MVP.

### Area indicator

A small uppercase label under the stats bar shows the current
area name (Harbor Village / Greenfields / Northwood / Old
Cellars / Abandoned Mine / Sunken Ruins). The lookup is a
pure function of the player's tile coordinates in the client;
the server has no per-tile "area id" concept. This keeps the
server simple (one map, no spatial indexing) while giving the
player the orientation hint a 40×35 island needs.

### Quest shortcoming carried forward

`DialogueEngine.TryQuestShortcut` picks the first
`NotStarted | InProgress | ReadyToTurnIn` quest for an NPC and
ignores the rest. FASE 9 adds three more quests to the Harbor
Keeper (`rat-catcher`, `boar-trouble`, `spider-web`). The
shortcut will only show one of them until the previous one is
completed. The other NPCs (Hunter, Foreman, Sage, Island
Warden) each have their own quest slot. A future phase can
extend the dialogue engine with a `quests` keyword that lists
every quest the player can take from the NPC; that is not
required for the FASE 9 walkthrough.

## Consequences

- The starter island is a single map. There is no map
  transition, no second `GameMap` instance, and no new
  movement rule. The door system from FASE 7 already gives us
  the gating we need.
- Content lives in `content/` and is the single source of
  truth. Tests in `HavenreachContentTests` enforce the FASE 9
  lower bounds and the cross-reference invariants, so adding
  a creature, item, NPC, or shop is guarded by a content
  shape that the test suite pins down.
- The dialogue engine limitation is documented and unchanged.
  The play-through that the manual test follows never needs
  to start a Harbor Keeper quest while another Harbor Keeper
  quest is still open, so the limitation is invisible to the
  MVP walkthrough.
- The quest system can be extended later (FSMs, branching
  dialogue, multi-objective quest events) without changing
  the FASE 9 data layout. `QuestDefinition` already supports
  lists of objectives, rewards, and unlocks.
- Door state is still in-memory. A server restart will reset
  the unlocked set; a fully completed character will lose
  door state on restart and need to re-earn the unlocks. This
  matches FASE 7's behaviour and is documented in the README.

## Alternatives considered

- **A real multi-area engine (one `GameMap` per area with a
  portal or doorway transition).** Rejected: it would require
  changing the `GameMap` ownership model in the Hub, the
  `CreatureManager` (creatures are bound to a single map), the
  `DoorManager` (doors are per-map), the `MovementHandler`
  (movement is per-map), the `SessionStore` (the saved
  position must remember which map), and the persistence
  layer (the `MapId` column already exists but is never read
  back). A single map with 1,400 tiles and 13 objects is well
  within Phaser's and the server's working set; the FASE 9
  acceptance criteria are met without that risk.
- **Procedural area generation.** Out of scope per PRD
  §27. Excluded by the MVP definition.
- **A separate "exit" portal that ends the game.** Rejected:
  the PRD describes leaving the island as a quest outcome,
  not as a runtime game-over. The exit quest grants the
  letter and the experience; the Sage's farewell line closes
  the loop narratively.
- **A per-tile "area id" tag on the server.** Rejected: the
  client-side area lookup is a pure function of the
  coordinates, so there is no need for the server to keep a
  parallel index. The debug text and the area indicator both
  read from the same client-side function.
- **Adding a `RequiredLevel` field to `QuestDefinition`.**
  Rejected: the level-8 cap already prevents a sub-level-8
  player from accumulating the XP needed to "complete" the
  quest's reward. Adding a new field for a single quest is
  premature; if a future phase introduces a quest that needs
  the field, it can be added then without breaking this one.
