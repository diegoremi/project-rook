# ADR 0004 — Inventory and loot model

## Context

FASE 4 requires a complete loot-to-equipment pipeline: creatures drop loot in corpses,
players pick up items, store them in a backpack, and equip weapons/shields/armor that
modify combat stats. The server must own all inventory state and prevent duplication.

## Decision

Use a **slot-based container model with server-side inventory authority**.

- `ItemDefinition` is a data-driven record loaded from `content/items/*.json`. Each item
  defines category, weight, stackability, max stack, equipment slot, and combat bonuses.
- `Container` is a fixed-capacity slot array (`ItemStack?[]`). It supports:
  - Add with automatic stack merging for stackable items.
  - Move (merge same items, swap different items).
  - Split (take a portion into an empty slot).
  - Container cycle prevention (a container item cannot be placed inside itself).
- `Inventory` wraps equipment slots (`Dictionary<EquipmentSlot, ItemStack?>`) and a
  backpack (`Container`). It supports:
  - Equip (from backpack slot → equipment slot, with swap if occupied).
  - Unequip (from equipment slot → backpack, except backpack itself).
  - Pick up (add item from corpse to backpack with merging).
  - Split and move within backpack.
- `Corpse` is a temporary world container created when a creature dies. It holds
  server-generated loot. `CorpseManager` tracks corpses with a global lock for
  thread-safe pickup.
- `LootGenerator` rolls each loot table entry independently using `IRandom.NextDouble()`.
- Equipment bonuses are calculated dynamically: `EffectiveAttack = BaseAttack + sum(equipped.Attack)`.
  Same for Defense and Armor.
- Players start with a Worn Backpack equipped (capacity 20). No other starting items.

## Consequences

- All inventory state is in-memory on the server. No persistence (FASE 5).
- Corpse pickup is atomic under a global lock — two players cannot duplicate the same
  loot item.
- Stack merging is automatic when picking up or moving items.
- Container cycle prevention is enforced at the `Container.AddItem` level.
- Equipment bonus calculation is O(equipment slots) = O(7) per attack — negligible.
- Backpack unequip is disabled to prevent the paradox of a backpack inside itself.
- Corpse visibility is tracked per-session similar to creature visibility, with
  enter/leave events sent by `GameLoopService`.

## Alternatives considered

1. **Weight-based inventory** — items have weight, total weight limited by capacity.
   More complex, not needed for MVP per PLAN.md ("Capacidad por peso, salvo que sea
   necesaria para el modelo"). Slot-based is simpler and sufficient.

2. **Nested containers** — containers inside containers. Adds complexity for cycle
   detection and UI. Not needed for FASE 4. Flat backpack slots are sufficient.

3. **Per-corpse locks instead of global lock** — more scalable but unnecessary for
   20 concurrent players. Global lock is simpler and correct.

4. **Client-side inventory prediction** — client shows inventory changes before server
   confirms. Adds complexity and risk of desync. Server-authoritative is simpler.
