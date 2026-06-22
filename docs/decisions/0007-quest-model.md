# 0007 — Quest model and reward delivery (FASE 7)

## Context

FASE 7 introduces the first end-to-end quest, **Cellar Infestation**:
the player talks to the Harbor Keeper, accepts the work, collects
five beetle shells, returns and receives coins, flasks, experience
and a door unlock. The PRD (§19) and the PLAN (§FASE 7) demand:

- Explicit quest states: NotStarted, InProgress, ReadyToTurnIn,
  Completed.
- Data-driven quest definitions.
- A collection objective that integrates with the existing
  inventory.
- Reward delivery (items, experience) and unlocking side-effects
  (a door).
- Progress persistence so reconnecting does not lose work.
- Prevention of double reward claim.
- A basic quest log visible to the player.

The existing system already has:

- Server-authoritative transactions (ADR 0006).
- Money is a stackable inventory item; the merchant and healer
  operate on top of that.
- A character entity with `EquipmentJson`, `BackpackJson`
  persistence.
- A keyword-based dialogue engine for the NPCs introduced in
  FASE 6.
- Door placements are not yet modelled, but the Tiled map already
  has an `Objects` layer and a working movement handler.

## Decision

### Quest data lives in `content/quests/`

`QuestDefinition` is a record with:

- `id`, `name`, `description`.
- `giverNpcId`, `turnInNpcId` (defaults to `giverNpcId`).
- A list of `QuestObjectiveDefinition`. For FASE 7 the only
  supported type is `CollectItem` (item id + required quantity).
  More types can be added in later phases.
- A list of `QuestRewardDefinition`. Each reward is either
  `Item(itemId, quantity)` or `Experience(amount)`.
- A list of `QuestUnlockDefinition`. The only supported type is
  `Door(doorId)`.

The content format is plain JSON. Unknown types or missing
required fields cause the loader to fail fast at server start,
which is the same contract used by the existing
`ItemDefinitionLoader`, `NpcDefinitionLoader`, etc.

### Quest state machine

`QuestState` is a four-state enum exposed over the wire as a
string: `NotStarted`, `InProgress`, `ReadyToTurnIn`,
`Completed`. Transitions are explicit and owned by
`QuestService`:

- `Accept`: `NotStarted` → `InProgress`. Idempotent — re-accepting
  a quest already in `InProgress` (or beyond) is a no-op.
- `UpdateProgressFromInventory`: read-only inspection of the
  player's backpack. When all objectives are complete the state
  flips to `ReadyToTurnIn`.
- `TurnIn`: `ReadyToTurnIn` → `Completed`. This is the only
  call that mutates inventory for rewards AND for the turn-in
  items. It validates backpack capacity up front, runs the
  reward mutations, then consumes the turn-in items. If the
  second step fails (e.g. the player somehow lost the shells
  between the progress check and the turn-in), the rewards are
  rolled back.

`TurnIn` returns a typed `QuestProgressUpdate` so the Hub can
emit `QuestCompleted`, `InventoryUpdated` and the unlock
notifications without a second service call.

### Persisted on the character

A new nullable `QuestsJson` column on `characters` stores the
serialized `QuestLog`. The existing `CharacterInventorySerializer`
pattern is reused: `QuestLogSerializer.Capture` / `Restore`
round-trip the log. The migration is `20260618140000_AddCharacterQuests`.
A null or empty column on a legacy character produces an empty
log, which is the same forgiving path used for the equipment /
backpack JSON.

The same `CharacterSaveService` (periodic + on-disconnect) and
the same on-disconnect path used by `GuestSession.WriteTo` save
quest progress. No new save mechanism is introduced.

### Doors on the map

Doors are `type=door` objects in the existing Tiled `Objects`
layer, parsed by `TiledMapLoader` and exposed as a new
`TiledMap.Doors` collection. `DoorPlacement` lives in
`ProjectRook.Domain` so the `Game` project can use it without
referencing the API project. A new `DoorManager` (singleton in
the API process) owns the unlocked set. The GameHub calls
`DoorManager.Blocks(position)` after a successful
`MovementResult` and rejects the move with a clear message; the
movement handler itself stays unaware of doors so the Domain
project has no dependency on the Game project.

`QuestService.TurnIn` returns the unlocked entries; the Hub
emits a single `DoorUnlockedEvent` to the player and to
nearby players so the visual sprite (placeholder for FASE 7) can
be hidden. Door unlock is in-memory for the MVP; a full
persistence story for doors is deferred to a later phase
because the MVP map is single-area.

### Quest-aware dialogue

The dialogue engine is extended with two new actions
(`AcceptQuest`, `TurnInQuest`) and a `questContext` parameter.
Three keywords — `accept`, `progress`, `deliver` — are
shortcuts that map to a quest action when the player has an
active quest from the same NPC. The fallback keyword set still
serves players with no quest. The Harbor Keeper JSON was
updated to use the new keywords.

`DialogueLine` gains a `QuestId` field. The client uses it to
call `AcceptQuest` / `TurnInQuest` over the wire when the
action is one of the new ones. The client also has a `Q` key to
toggle the quest log panel and a `GetQuestLog` Hub call to
fetch the snapshot on demand.

### Auto progress on pickup

`GameHub.PickUpItem` calls `QuestService.UpdateProgressFromInventory`
for every quest definition after the inventory mutation. The
service clamps each `CollectItem` objective to the quantity in
the backpack and flips the quest to `ReadyToTurnIn` when all
objectives are met. The client receives a `QuestProgress`
event so the quest log can be refreshed without a polling loop.

### Server authority

- The client only sends `questId`. The server resolves the
  quest, the player progress, the rewards and the unlock.
- `TurnIn` re-validates the player's backpack before granting
  rewards. It rejects with a typed reason when the backpack is
  full or the turn-in items are gone.
- The `DoorUnlockedEvent` is broadcast only by the server.

## Consequences

- New content is a single JSON file. Adding "talk to NPC X" or
  "kill N creatures" objectives only requires extending the
  `QuestObjectiveType` enum and the `UpdateProgressFromInventory`
  method. The wire protocol stays stable.
- A corruption of `QuestsJson` produces an empty quest log and
  a single warning at character load. No data is lost outside
  the quest slot.
- Doors are an in-memory concept for the MVP. A server
  restart resets the unlocked set. The Cellar Infestation
  quest is short enough that the player is unlikely to
  disconnect between turning the quest in and walking through
  the door; if they do, they can simply re-talk to the Harbor
  Keeper and re-complete the quest. Full door persistence is
  scheduled for FASE 9 (Havenreach content).
- The `QuestService` is a pure domain service. It does not
  touch the database, SignalR, the inventory file format, or
  the dialogue engine. The tests in `QuestServiceTests` cover
  every state transition without any infrastructure.
- The `AcceptQuest` / `TurnInQuest` Hub methods are thin
  wrappers around `QuestService` plus the same distance and
  state checks used by `SayToNpc` / `BuyFromNpc`. They exist
  so a future "quest log" UI can trigger a turn-in without
  going through dialogue.
- The client and server now agree on a new `QuestId` field
  inside `DialogueLine`. Older clients that ignore the field
  fall back to a generic action and can still complete the
  quest by typing the keyword manually.

## Alternatives considered

- **A standalone quest module with its own persistence table
  (`character_quests`).** Rejected: a JSON blob inside the
  character row is enough for the MVP. The character table
  already carries the equipment and backpack JSON, the
  migration is trivial, and a single transaction captures the
  full save state. A relational table would help with quest
  analytics but is out of scope for the MVP.
- **A quest state machine driven by the dialogue engine.** A
  small FSM per quest could model the Harbor Keeper's offer
  more richly. Rejected: the keyword shortcut model
  (`accept` / `progress` / `deliver`) is enough to demonstrate
  the quest loop and keeps the dialogue engine stateless.
  FASE 8 or 9 may add an FSM for branching quests.
- **A separate `Quest` aggregate root in C#.** Rejected: the
  quest state lives in `GuestSession.Quests` because it is
  coupled to the player's inventory and the dialogue state
  for the duration of a session. The content (the
  `QuestDefinition`) is the only thing that could be a true
  aggregate root, and it is already a record.
- **Generic objective and reward types** (`"objective":
  { ... }`). Rejected for FASE 7: only one objective type and
  two reward types are needed. The enum-based model is more
  honest about the scope and keeps the JSON tidy.
- **Door unlock persisted on the character row.** Deferred:
  the MVP only has one door, and a server restart today
  simply resets it. Persistence will be added when the
  Havenreach map lands in FASE 9.
