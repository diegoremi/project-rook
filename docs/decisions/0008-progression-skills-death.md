# 0008 — Progression, skills, death and level 8 (FASE 8)

## Context

FASE 7 delivered a quest loop on top of the FASE 5/6 economy.
The player can now kill creatures, pick up loot, accept a quest,
and turn it in for rewards. There is still no progression system
that makes the player stronger, no skill growth, and no real
consequence for dying. The PRD §12-13, §15.3, §20 and the PLAN
FASE 8 demand:

- A level cap of 8 for Havenreach.
- An experience table with growing thresholds.
- Level up restores a portion of health and bumps
  `MaxHealth` / `Attack` / `Defense`.
- Five skills: Sword, Axe, Club, Distance, Shielding.
  A skill advances when a related combat action happens.
  Advancement does **not** depend solely on damage dealt.
- A modest XP penalty on death, with level protected at 2.
- Capacity **and** weight for the character (existing
  backpack capacity stays slot-based).
- A visible skills panel and a clear level-up notification.
- Persistence of all of the above.

The existing system already has:

- Server-authoritative XP and level on `Character` and
  `GuestSession`.
- A level-aware `MaxHealth` for new characters and a
  working respawn flow in `GameLoopService.ApplyPlayerDefeat`.
- Server-side XP grants in `GameHub.AttackRequested` on
  creature kill.
- A `weight` field on `ItemDefinition` (loaded from JSON)
  but no actual weight enforcement.
- A quest/equipment/inventory JSON persistence model that
  FASE 8 can mirror for skills.

## Decision

### Experience table

`ExperienceTable` is a static, deterministic class in
`ProjectRook.Game.Progression`. It owns:

- `MaxLevel = 8` for the island.
- A `RequiredExperience` lookup table:
  `Level → XP needed to reach the NEXT level`. Level 1
  needs 50 XP to reach 2; the curve is hand-tuned and
  documented in code.
- `MaxHealthFor(level)` and `AttackFor(level)` /
  `DefenseFor(level)` tables, used both at character
  creation and at level up.
- A `LevelForTotalExperience(int totalXp)` lookup that
  returns the level corresponding to a given XP total.
  Capped at `MaxLevel`.
- `ApplyLevelUp(int newLevel, GuestSession session)` — pure
  function that bumps `MaxHealth` (with a partial heal of
  the new max), `Level` and the `Attack` / `Defense` base
  values, then returns a `LevelUpResult` describing what
  changed. It is **idempotent** when the session is already
  at the new level.

`CombatFormula` continues to operate on the existing
`Attack` and `Defense` properties; level-up updates the
session's `BaseAttack` / `BaseDefense` so the formulas
benefit transparently.

XP gain happens in exactly one place —
`GameHub.AttackRequested` after a kill — and is followed
by `ExperienceTable.LevelForTotalExperience` plus
`ApplyLevelUp` for every level boundary that was crossed.
A `LevelUpEvent` is emitted for each boundary and the
client shows a "You reached level N" system message.

### Skills

Five skills, defined as a `SkillType` enum:

```csharp
public enum SkillType
{
    Sword = 0,
    Axe = 1,
    Club = 2,
    Distance = 3,
    Shielding = 4,
}
```

`CharacterSkills` is a POCO with one `SkillProgress`
per `SkillType`. `SkillProgress` carries `Progress` (a
cumulative count of related actions) and `Level`
(derived from the progress using `SkillProgressTable`).
`SkillProgressTable` is hand-tuned: 0-50 ⇒ L1, 51-150
⇒ L2, ..., top level 10 at 4500 progress. The MVP only
needs the lower levels for the island; the table is
documented and centralised.

`SkillService.ApplyProgress(skills, skillType, points)`
adds `points` to the named skill's progress and updates
its level. It is pure: the same input produces the same
output. The service also returns the **delta** (levels
gained) so the hub can emit a `SkillProgressEvent`.

`SkillService.Snapshot(skills)` returns a flat list
suitable for the wire protocol.

### Combat integration

The Combat pipeline becomes skill-aware:

- `WorldPlayer` gains `Skills` and `MaxCarryWeight`.
- `CreatureManager.PlayerAttack` is unchanged
  externally, but `GameWorld.PlayerAttack` returns
  the equipped weapon so `GameHub.AttackRequested` can
  advance the matching skill on every successful
  attack (even on a miss that still connected). The
  attempt is the action, not the damage.
- `CreatureManager.ProcessAttacking` is unchanged
  externally, but `GameHub.AttackRequested` advances
  the player's `Shielding` skill whenever the player
  gets hit while a shield is equipped (an additional
  `PlayerDefendedEvent` is emitted for the client
  animation; the existing `PlayerDamagedEvent` still
  fires).
- Distance weapon support is readied in the data model
  even though no ranged weapon exists in the MVP loot
  table; the field is nullable on `ItemDefinition`.

The same `SkillService` is used for both flows, so the
rules live in one place.

### Death penalty

`DeathPenalty.Apply(session, creatureLevel)` returns a
`DeathPenaltyResult` containing the XP lost and a flag
indicating whether the level dropped. The rule is:

- Compute the loss as `max(5, currentLevel * 5)` XP.
  The current level is the level the player had right
  before death.
- The loss is clamped so the post-penalty XP never
  drops below the threshold of `Level - 1` (i.e. one
  level lower at most). For example, at level 3 the
  floor is the XP needed to reach level 3, not zero.
- A second floor protects **level 2**: a level-1 or
  level-2 character can never drop below level 2.
  Level-1 characters lose no XP.
- `Health` is set to `MaxHealth` on respawn (already
  happens in `ResetToSpawn`).

`GameLoopService.ApplyPlayerDefeat` is the only caller
of the penalty. The existing respawn message is
extended with a short summary of the loss.

### Carry weight

`Inventory` gains:

- `GetCurrentWeight(IReadOnlyDictionary<string,
  ItemDefinition> defs)` — total weight of every item
  in the backpack and equipment slots.
- `CanAddByWeight(itemId, quantity, defs, currentLoad,
  maxCarry)` — true if the new total would fit under
  the player's `MaxCarryWeight`.

`GuestSession.MaxCarryWeight` starts at `100` and grows
by `+15` per level, capped by the experience table.
`CurrentCarryWeight` is recomputed on every inventory
mutation and sent over the wire as part of the
`InventoryUpdatedEvent`. The pickup flow refuses an
item with a clear `Too heavy to carry.` reason.

The existing slot-based `Container.Capacity` stays in
place — weight and slots are two separate limits and
both must be respected.

### Persistence

A new nullable `SkillsJson` column is added to
`characters` via the `20260618170000_AddCharacterSkills`
EF Core migration. The default is `{"skills":[]}` for
fresh rows, and an empty JSON object on legacy rows
restores as five zero-progress skills.

`CharacterSkillsSerializer` round-trips a
`CharacterSkills` value the same way
`QuestLogSerializer` does. `GuestSession.WriteTo` /
`FromCharacter` are extended. `CharacterService.CreateAsync`
sends a starting `CharacterSkills` (all skills at 0
progress) instead of an empty log.

### Network contracts

New events (all flat records):

- `SkillsSnapshot(SkillInfo[] Skills)` — initial state
  returned by `EnterWorld` and on request.
- `SkillProgressEvent(string SkillType, int Progress,
  int Level, int LevelsGained)` — emitted on every skill
  change.
- `LevelUpEvent(int NewLevel, int MaxHealth, int Attack,
  int Defense)` — emitted on every level boundary crossed.
- `DeathPenaltyEvent(int XpLost, int XpRemaining,
  int Level, bool LevelDropped, string Summary)` —
  emitted on respawn.
- `InventoryUpdatedEvent` gains a `CurrentCarryWeight`
  and `MaxCarryWeight` field.

`WorldSnapshot` gains `Skills`, `MaxCarryWeight`.

`SkillInfo` carries `SkillType`, `Progress`, `Level`.

The wire protocol is additive; older clients ignore the
new fields and the server tolerates missing ones when
serialising back.

### UI

The client receives a new HTML element `#skills-panel`
(toggled with the `K` key) that lists the five skills
with their progress and level. `LevelUpEvent` triggers
a short banner at the top of the screen for two seconds.
`DeathPenaltyEvent` is appended to the system log.
`InventoryUpdatedEvent` updates the weight indicator on
the inventory panel.

## Consequences

- All XP, level, skill and weight rules live in
  `ProjectRook.Game.Progression` / `ProjectRook.Game.Skills`
  and are covered by deterministic xUnit tests. The
  game loop and the hub do not contain the rules.
- The save strategy is unchanged. A `SkillsJson` column
  piggybacks on the same `CharacterSaveService` and
  on-disconnect path used by quests, equipment and
  backpack.
- `MaxCarryWeight` is recomputed on level up so it stays
  consistent with `MaxHealth` / `Attack` / `Defense`.
  The client gets the new value through the same
  `LevelUpEvent`.
- `BaseAttack` and `BaseDefense` on the session are
  level-derived. Equipment bonuses continue to be
  additive on top of those base values through
  `Inventory.GetAttackBonus()` /
  `Inventory.GetDefenseBonus()`.
- The `WeaponSkill` field on `ItemDefinition` is
  nullable. Existing non-weapon items stay unchanged;
  Rusty Sword is updated to `"weaponSkill": "Sword"`.
  Wooden Shield is unchanged — Shielding advances on
  incoming hits, not on item use.
- Combat remains server-authoritative. Skill
  advancement uses the same inventory snapshot used
  for the attack, so the client cannot influence
  which skill advances.

## Alternatives considered

- **A `SkillState` aggregate root with its own
  persistence table.** Rejected: a single JSON blob
  matches the existing pattern (quests, equipment,
  backpack) and avoids a new table for a value that
  is always read and written together with the
  character.
- **Skill advancement triggered on damage dealt only.**
  Rejected by PRD §13 ("El avance no dependerá
  solamente de causar daño"). The chosen design
  advances on the *attempt* (attack that connects)
  and on incoming hits for Shielding, mirroring the
  classic progression feel without the player being
  able to game it by always missing.
- **A `SkillDefinition` content file for each skill.**
  Rejected: the five skills are intrinsic to the
  system, not content. A single `SkillProgressTable`
  C# constant is enough for the MVP. Future phases can
  introduce skill-specific content (e.g. a "training
  dummy" quest reward) if needed.
- **Weight-only capacity (drop slot capacity).**
  Rejected: PRD §15.3 distinguishes capacity (slots)
  and weight. The existing backpack uses slots and is
  already covered by tests. Weight is an *additional*
  check on pickup.
- **Apply the death penalty inside the
  `PlayerDefeatedGameEvent` flow in the game loop.**
  Accepted (the game loop is the only place the event
  is consumed) but the rule itself lives in
  `DeathPenalty` for testability.
