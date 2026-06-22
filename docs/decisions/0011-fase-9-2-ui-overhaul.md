# 0011 — FASE 9.2: UI overhaul (Diablo-style)

## Context

FASE 9 and 9.1 shipped the content and the play-through, but the
game screen itself was assembled from panels in awkward positions:

- The HP / XP / level stats lived in a top-right card **far from
  the player**, the opposite corner from where the avatar is
  centred on screen.
- The minimap (bottom-right) and the Quest Log (also bottom-right)
  shared the same anchor and **visually overlapped** when both
  were open.
- The Quest Log was a flat list of **accepted** quests. The
  DialogueEngine's `TryQuestShortcut` returned only the first
  relevant quest for an NPC, so a player who wanted to start
  "Rat Catcher" after completing "Cellar Infestation" with the
  same NPC had to type `accept` and hope they got the right one.
  The Available list was not exposed at all.
- The five skills were only visible behind a `K` modal, even
  though they are always present and always relevant.

The user asked for a Diablo-style layout where the character's
vital signs sit next to the character, where the minimap is a
fixed top-right corner, and where the player can see every
available quest before they have to commit to one.

## Decision

### 1. Player orb replaces the top-right stats panel

A new `player-orb` block is fixed at `bottom: 8px; left: 50%;
transform: translateX(calc(-50% - 220px));`. It contains:

- A small framed "Lv" badge on the left
- An HP row (thick bar) and an XP row (thinner bar) on the right
- The current area name underneath

The XP bar uses the **same threshold values as the server's
`ExperienceTable.RequiredExperienceByLevel`** (0, 0, 50, 170, 390,
750, 1290, 2070, 3170), so the orb shows progress toward the next
level exactly the way the server computes it. The `K` to level up
stays 3170 and the bar fills 100% at level 8.

The top-right slot is now used by the minimap, which moves up.

### 2. Minimap moves to top-right

`minimap-panel` is now `top: 8px; right: 8px;` (was `bottom: 8px;
right: 8px;`). Canvas is shrunk from 200×160 to 180×140 to free
space for the floating action buttons on the right edge. The
legend is shortened ("Mob" instead of "Creature") to fit the
smaller width.

### 3. Persistent skill bar replaces the K-only skills modal

A new `skill-bar` block is fixed at `bottom: 8px; left: 50%;
transform: translateX(-50%);`, **horizontally centered on the
screen** (and visually adjacent to the orb). It contains five
56×56 px slots, one per skill type, ordered Sword · Axe · Club ·
Distance · Shielding. Each slot has:

- A unicode icon (⚔ 🪓 🏏 🏹 🛡)
- The skill level number
- A small progress bar (mirroring `SkillInfo.progress` 0-100)
- A hotkey number 1-5 in the bottom-right corner (visual; skills
  are still passive — see limitations)

`K` keeps opening the previous detailed modal for the player who
wants more info on each skill.

### 4. Floating action buttons (right edge)

Three 44×44 px circular buttons are stacked vertically along the
right edge, anchored to `top: 50%; transform: translateY(-50%);`:
🎒 Inv (I), 📜 Quests (Q), ⚔ Skills (K). The active button gets a
border highlight + tinted background so the player can see at a
glance which modal is open. The Q button tracks the Quest Log
state. The keyboard hotkeys continue to work.

### 5. Quest log with Available / Active tabs

The Quest Log moves to `right: 60px; top: 50%; transform:
translateY(-50%);` (between the right edge and the floating
buttons) and gets two tabs:

- **Active** — every quest the player has accepted, with state,
  description, and per-objective progress (existing behaviour).
- **Available** — every quest the player has not yet accepted that
  is offered by the NPC they are currently standing next to.
  Each entry has an `[Accept]` button that calls the new
  `AcceptQuest` hub method.

The new wire format is:

```csharp
public sealed record QuestLogSnapshot(
    QuestInfo[] Active,
    QuestInfo[] Available,
    string? NearNpcId);
```

`GetQuestLog(string? nearNpcId = null)` accepts an optional NPC
id. The server validates the player is within
`NpcInteractionRadius` before including the Available list — the
client cannot see what the Sage in the Sunken Ruins is offering
while standing in the Northwood.

### 6. The "only one quest" problem is fixed in two places

**Server side:** `GameHub.AcceptQuest` (the existing RPC) now
gates on the player being within `NpcInteractionRadius` of the
quest's `GiverNpcId`. This is the same gate the dialogue flow
already has, applied to the new "Accept from log" path.

**Dialogue side:** `DialogueEngine` now treats the player input
as a full command line. The first token is the keyword, the rest
is the argument. Three things follow:

- The new `quests` keyword lists every quest this NPC offers that
  the player has not yet accepted.
- The existing `accept` keyword without an argument still picks
  the first relevant quest (preserves backwards compatibility for
  players who have memorised that flow).
- The new `accept <questId>` form picks that specific quest, even
  if it is not the first in the list. The engine rejects
  `accept <id>` when the named quest belongs to a different NPC.

### 7. Tutorial banner update

The one-time welcome banner now mentions `quests` in the dialog
hint so first-time players know the new keyword exists.

## Consequences

- HP/XP are **next to the player** at all times. No more head
  flicking to the corner during combat.
- The minimap no longer overlaps with the Quest Log.
- Players can now see **all available quests from the NPC they
  are standing next to** before they commit. Two open sessions
  no longer feel like one of them is hidden behind the engine.
- A player can `accept rat-catcher` instead of accepting whatever
  the engine happens to pick first, which makes the multi-quest
  NPCs in the starter town usable.
- The new skill bar surfaces skill levels and progress at a
  glance, even when the K modal is closed. Hovering a slot shows
  the full name in a native browser tooltip.

## Alternatives considered

- **Modal skill bar that auto-opens on first kill.** Rejected:
  it would block the player's view during the moment they most
  want to read combat feedback. A passive bar at the bottom is
  the right balance.
- **A full quest-board screen** (like World of Warcraft's
  in-city boards) instead of an NPC-driven Available list.
  Rejected: FASE 9's content is per-NPC, not per-quest-board, and
  re-shaping the world to fit a board would invalidate the
  existing quest definitions and the lore. The Available tab on
  the Quest Log gives the same discoverability in a Tibia-style
  frame.
- **Auto-opening the Quest Log when talking to an NPC.**
  Rejected per the user's choice. Auto-opening was the default
  suggestion but the user picked "manual Q" because it keeps the
  dialog and the log decoupled — a player can browse the log
  without re-triggering the conversation.
- **Replacing the existing `accept` keyword with `accept <id>`
  only.** Rejected: existing players have muscle memory for the
  bare `accept` and the new flow needs the bare form too (when
  there is only one quest in scope, asking for the id is busywork).
  Both forms coexist.

## Limitations carried forward

- The skill bar hotkeys 1-5 are visual placeholders. Tibia and
  Rookgaard do not use active skills in this phase, and the
  FASE 9.2 deliverable does not introduce a new combat verb.
- The floating action buttons use ASCII letters as icons (I, Q,
  K) instead of art. A pixel art set is for FASE 10.
- The Available tab only shows quests from one NPC at a time
  (the nearest). A quest-board view is for a future phase.
- `quests` keyword response is plain text. A rendered panel that
  parses the same data is for a future phase if needed.
