# 0006 — NPC and economy model (FASE 6)

## Context

FASE 6 introduces NPC interaction, keyword-driven dialogue, a merchant
economy and a basic healer. The project must satisfy several
constraints from `PRD.md` and `PLAN.md`:

- NPCs must live in the world and be visible to nearby players
  (PRD §17, PLAN §FASE 6).
- Conversations are triggered by keywords (`hi`, `shop`, `heal`,
  `help`, `farewell`, plus content-defined ones).
- Buying and selling must be server-authoritative, validate money
  and item ownership, and persist on the same path as the rest of
  the character state.
- Money must be a stackable item (PRD §15.2: "Las monedas serán
  objetos stackable durante el MVP"). The character therefore
  carries coins as a stack of `copper-coin` items in the backpack,
  not as a separate integer field.
- Restarting the server must not revert a confirmed purchase
  (PLAN §FASE 6 acceptance criteria).
- Transactions from the same character must not be duplicated
  even if multiple requests race.

## Decision

### Money as an inventory item

`copper-coin` is a regular `ItemDefinition` (category `Coin`,
stackable, `maxStack=100`, `buyValue=1`, `sellValue=1`). Player
money is therefore represented as one or more stacks of
`copper-coin` inside the existing backpack container. There is no
`Money` field on `Character`.

This keeps a single persistence path: the existing
`EquipmentJson` / `BackpackJson` JSON columns already capture the
entire inventory, including any coin stacks. The existing
`CharacterSaveService` (periodic + on-disconnect) already covers
the "restarting the server does not revert a purchase" requirement
without any new save mechanism.

### New `RemoveQuantity` and `CanAdd` primitives

`Container` grows two new methods:

- `RemoveQuantity(itemId, quantity) -> InventoryResult` removes
  across stacks, atomically. It precomputes the available count
  and returns `InsufficientQuantity` without touching any slot if
  there is not enough. This avoids partial state on failure.
- `CanAdd(itemId, quantity) -> bool` answers "would `AddItem`
  succeed right now?" and is used by `ShopService` to validate
  backpack space before charging the player.

`Inventory` exposes thin wrappers (`RemoveItemQuantity`,
`CountItemQuantity`, `CanAddItem`) that add the
`NoBackpackEquipped` guard.

### NPC placement and content

NPCs are placed as `type=npc` objects in the existing Tiled
`Objects` layer of the map. Each object carries an `npcId`
property that references a content file in `content/npcs/*.json`.
A new `TiledMap` record wraps the `GameMap` plus a list of
`NpcPlacement { NpcId, Position }` parsed by the existing
`TiledMapLoader`. The loader validates the placement is on a
walkable tile and fails fast at startup if the referenced NPC is
missing — content is validated before the world is built.

NPC content (`NpcDefinition`) contains:

- `name` (shown in dialogue title and above the sprite)
- `color` (placeholder until proper sprites exist)
- `greeting` (returned when the player says `hi`)
- `keywords`: map of keyword → response. Two sentinel values
  (`__OPEN_SHOP__`, `__HEAL__`) trigger an action instead of a
  plain text reply.
- `shopId` (optional): the merchant catalog to open when the
  action is `__OPEN_SHOP__`.

### Dialogue engine

`DialogueEngine` is pure. It:

- Lowercases and trims the keyword; extra trailing words are
  ignored (`"help me"` matches `"help"`).
- Falls back to a generic "I don't understand" line for unknown
  keywords.
- Interprets the sentinel responses and returns a typed
  `DialogueResponse { Text, Action, NpcName }`.

This keeps dialogue testable without spinning up a hub or a map.

### Shop service

`ShopService` is stateless. Given an inventory and a `ShopDefinition`,
it can:

- Build a `ShopItemInfo` catalog (sourced from the existing
  `ItemDefinition` `BuyValue` / `SellValue`).
- `Buy(shopId, itemId, quantity, inventory)`: validates item is in
  the catalog, checks `count("copper-coin") >= price`,
  checks backpack can receive the new stack, removes coins, adds
  the item. If the second mutation fails, the first is rolled back.
- `Sell(itemId, quantity, inventory)`: refuses quest items and
  copper coins, validates ownership, removes the item, adds
  copper-coin stacks worth `sellValue * quantity`. Same rollback
  contract.
- `Heal(inventory, health, maxHealth, ...)`: refuses if health is
  full, charges 5 copper coins, returns the new health. The
  caller applies the new health to the session.

`ShopService` never touches the database or SignalR. It is a pure
domain service.

### Conversation state on the session

Conversation is per-session, not per-NPC. `GuestSession` carries
two nullable fields:

- `ActiveNpcId`: the NPC the player is currently talking to.
- `ActiveShopId`: the shop catalog the player is currently
  browsing (only set when an `__OPEN_SHOP__` action fires).

Both are cleared when the player walks out of the interaction
radius (validated on every `SayToNpc` / `BuyFromNpc` /
`SellToNpc` call), on `EndNpcConversation`, on respawn, and on
disconnect.

### Server-authoritative transactions

Every transaction goes through the `GameHub`. SignalR processes
one method call per connection at a time, so the
inventory reads and writes inside `ShopService` are effectively
serialized per character. There is no need for a separate lock
on the inventory because the session is the unit of concurrency
and only one connection can hold a session (see ADR 0005).

The Hub re-validates distance (Chebyshev ≤ 1), re-validates the
active conversation and shop, and never trusts the client's
choice of which NPC to talk to. The client only sends `npcId`,
`keyword`, `itemId`, and `quantity` — the server resolves all
prices, quantity caps, ownership and money.

### Client surface

A new `T` keybinding starts a conversation with the nearest NPC
within Chebyshev distance 1. Once the dialog panel is open, the
client captures the input and forwards each line to
`SayToNpcAsync`. The server returns a single
`DialogueResponseEvent` per line, with an `action` field that
drives the client UI:

- `greet` / `say`: show the line, keep the panel open.
- `openShop`: render the shop panel alongside the dialog.
- `heal`: receive a `HealthChangedEvent`; close the shop.
- `farewell`: close both panels and end the conversation.

The shop panel is a separate DOM panel that renders one row per
`ShopItemInfo`. Each row exposes `Buy 1` and `Sell 1` buttons.
The wire protocol still accepts a quantity parameter so that
future stacking purchases are a client-only change.

## Consequences

- Adding a new NPC is a two-step process: drop a JSON file in
  `content/npcs/`, add an object to the Tiled map. No code
  change is needed for flavor NPCs.
- Adding a new merchant is the same plus a `content/shops/*.json`
  referencing the item ids the merchant should sell.
- Pricing is shared with the existing `ItemDefinition.BuyValue`
  and `SellValue` values, so the loot table, the merchant
  catalog, and the future auction house will all read from the
  same source of truth.
- Money is captured by the existing periodic save (default 30s)
  and the on-disconnect save, so an unscheduled crash within
  30s of a purchase can still lose the last few transactions.
  Acceptable for FASE 6; documented in the README.
- `copper-coin` is special: it never appears in the shop catalog
  (`ShopService.Buy` would refuse anyway, but the merchant
  catalog builder does not include it because no shop JSON lists
  it). The merchant also refuses to buy it back from the player
  (`ShopService.Sell` explicitly returns `ItemNotForSale`).
- The dialog engine is keyword-only — no state machine, no
  branching conversations, no scripts. FASE 7 (quests) will
  introduce a quest state machine that can drive richer NPC
  dialogue; the engine will be extended then, not now.

## Alternatives considered

- **Separate `Money` field on `Character`.** Rejected: it
  duplicates state (the coins also exist as a stack in the
  inventory) and requires a new migration. The PRD explicitly
  says coins are stackable items in the MVP.
- **Money in a separate `purse` container.** Rejected for FASE 6:
  the PRD does not require a dedicated purse slot, and treating
  coins as a normal backpack stack keeps the existing
  `Inventory` API intact.
- **Server keeps a global shop inventory and tracks stock.**
  Rejected: out of scope for FASE 6, and the merchant has
  unlimited stock. Adding stock tracking would mean a new
  domain service and new persistence. Revisit if a later phase
  adds a finite-resource economy.
- **Full state-machine dialogue (FSM, branching).** Rejected: too
  much for FASE 6. The current keyword model is enough to
  demonstrate the social loop and to expose shop / heal actions.
  Quests (FASE 7) will add a state machine that can dispatch
  different keyword responses based on quest progress.
