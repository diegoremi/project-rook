# 0010 — FASE 9.1: sanctuary layout, working doors, click interactions, minimap

## Context

FASE 9 shipped the full Havenreach content set on a single 40×35 map,
but the play-through surfaced four issues:

1. **The doors were bypassable.** The `old-cellar-door` at (12, 19), the
   `ruins-door` at (27, 19), and the `mine-door` at (25, 4) all sat in
   multi-tile-wide openings between the rooms. A `cave-beetle` could
   walk around the locked door by stepping one tile to the left or
   right; the `DoorManager` blocks movement only at the exact tile of
   the door object, so a 2-tile-wide corridor or a 3-tile-wide opening
   turns the lock into a suggestion.

2. **There was no clear sanctuary.** The starter island's design
   intent (Tibia/Rookgaard style) is that the town is a creature-free
   safe zone where the player buys gear, heals, takes quests, and
   rests. FASE 9 had `cave-beetle` spawns inside Harbor Village
   ("brown-rat" on the village edge) and three of the nine NPCs
   (Quartermaster, Hunter, Foreman, Sage) scattered around the
   wilderness. NPCs running into the player in the starter town is
   jarring, and a shopping NPC living in the deep forest is even more
   so.

3. **The interaction model was keyboard-only.** Combat and NPC
   dialogue both required the player to walk next to a target, press
   `E` for NPCs or use the `Tab`/attack hotkey for creatures, with
   no mouse affordance. Modern browser MMOs are click-driven.

4. **The 40×35 map was too small to read.** The player had no
   way to see where the next area was, where they had already
   explored, or which doors were still locked. A minimap is the
   standard answer.

## Decision

### 1. A wider, 1-tile-wide corridor map (50×40)

The map grew from 40×35 to **50×40** and the layout was redrawn so
that every door sits on a 1-tile-wide passage:

- **Mine corridor** is 1 row tall, 2 cols wide (cols 33-34, row 5).
  The `mine-door` at (33, 5) blocks the only east-west passage at
  that row.
- **Old Cellar corridor** is a single tile (14, 25). Greenfields
  was shifted from cols 11-38 to cols 15-34, so (14, 25) is the
  only walkable boundary between Old Cellars and Greenfields.
  A new test asserts that the bypass routes (13, 25) and (15, 26)
  are walls.
- **Sunken Ruins corridor** is a single tile (35, 25) with the
  same invariant: (34, 26) and (36, 25) are walls.

The Harbor ↔ Greenfields corridor is 2 cols × 2 rows
(cols 24-25, rows 17-18) and has no door — it is the always-open
"front gate" of the sanctuary. The Northwood ↔ Harbor corridor
is 2 cols × 1 row at row 5, also with no door.

### 2. Sanctuary: 6 NPCs in town, 3 NPCs in the field

`harbor-village.json` now places:

- **Sanctuary (cols 17-32, rows 1-16, 6 NPCs):**
  Harbor Keeper, Bran the Trader, the Quartermaster, Maren the
  Healer, the Herbalist, the Island Warden.
- **Field (3 NPCs):**
  Hunter in the Northwood (lore: hunting the local wolves),
  Foreman in the Abandoned Mine (lore: working the lower tunnel),
  Sage in the Sunken Ruins (lore: a hermit studying the old
  passage).

`harbor-village-spawns.json` is now an empty spawn list; the
sanctuary is creature-free. `HavenreachContentTests` asserts both
the empty sanctuary spawns and the 6-and-3 NPC split.

### 3. Click interactions on the game scene

`game-scene.ts` adds a `pointerdown` handler that:

- Picks the closest NPC within a 20px radius of the click and, if
  the player is within 2 tiles of that NPC, calls
  `interactWithNpcAsync`; otherwise it logs "You need to get
  closer to talk to {npc}."
- Picks the closest creature within a 20px radius and calls
  `tryAttack(creatureId)`. This both selects the target (yellow
  highlight) and fires an attack in the same click.

NPC clicks take priority over creature clicks when both overlap.
The keyboard controls (`E`, `Tab`, `Space`) keep working as a
fallback. The tutorial banner is updated to mention clicking.

### 4. Minimap in the bottom-right corner

`client/src/rendering/minimap.ts` introduces a `MinimapRenderer`
that draws a 200×160 px canvas representation of the map:

- Walkable tiles (`tileIsSolid === false`) render as a flat colour
  keyed by tile id (ground vs grass).
- NPCs are green dots, creatures are amber dots, doors are gold
  squares (darker gold when unlocked).
- The player is a blue circle with a white outline.
- The renderer is repainted whenever the player or a creature
  moves, when a door unlocks, and on world entry.

The data source is the Phaser tilemap itself: `extractTiles`
walks the `Ground` layer once at scene start and caches the
GID array plus the set of solid GIDs from the tileset. The
renderer takes a `MinimapSnapshot` and is otherwise stateless.

## Consequences

- Doors are now effective. A locked `old-cellar-door` truly blocks
  every path from Greenfields into Old Cellars; the same is true
  for the other two. `TiledMapLoaderTests.Doors_sit_on_1_tile_wide_corridors`
  is the regression test that pins this.
- The sanctuary is a real safe zone. Players can stand in Harbor
  Village without creatures attacking them and find all the
  services (shops, healer, herbalist, main quest giver) within a
  6-tile walk.
- Mouse and keyboard are interchangeable for combat and NPC
  interaction, which matches modern browser MMOs.
- The minimap gives the player spatial context on a 50×40 map
  without taking more than a 200×160 area of screen.

## Alternatives considered

- **A multi-area engine with a portal transition.** Rejected for
  the same reasons as ADR 0009: it would require a second
  `GameMap` instance, a `MapId` column, and per-map state.
  Fixing the corridors is a 6-tile coordinate change.
- **Auto-pathfinding the player to the clicked target.** Out of
  scope. The existing keyboard movement already covers
  pathing; clicking only initiates the action (attack or
  dialogue), not the walk.
- **A full overview map on a separate screen.** Rejected: a
  corner minimap is the conventional solution and fits the
  existing screen real estate.
- **Click-to-walk.** The existing WASD/arrow movement is
  sufficient and the existing movement cooldown already gives
  the click-to-attack a meaningful gate. A click-to-walk
  redesign can come later if needed.
- **Removing the field NPCs entirely.** Rejected: the Hunter,
  Foreman, and Sage each have a lore-justified reason to be
  out in the field, and their quests need a quest-giver NPC
  in the area where the relevant creatures are. Moving them
  to the sanctuary would break the "go to the place, fight
  the things, talk to the local expert" loop.
