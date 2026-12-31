# Project Rook

A browser-based, tile-based 2D MMORPG inspired by the design principles of classic
MMORPG starter islands. The first milestone is the original starter island **Havenreach**,
playable from level 1 through level 8.

All content (maps, sprites, sounds, dialogues, NPC names, creature names) is original or
project-owned placeholder. No proprietary assets are used.

See [`PRD.md`](./PRD.md) for product requirements and [`PLAN.md`](./PLAN.md) for the
phase-by-phase implementation plan. Agent guidelines live in [`AGENTS.md`](./AGENTS.md).

---

## Play online with one friend

The phase 10 external playtest uses a separate build for the exploration map.
Choose **Crear partida**, then **Copiar invitación**. Send the copied invitation
to a friend on another computer. The address bar alone does not grant a seat.
Use **Continuar** in the same browser to rejoin. Save the room address as a
bookmark if you want to return to a room other than the most recent one.

### Local chat and proximity voice

Press `Enter` or tap **Chat**. Choose **Susurrar** (2 tiles), **Hablar** (7) or
**Gritar** (14). A diagonal counts as one tile. Speech bubbles and the temporary
chat log show messages from the same floor. Press `Esc` to close.

Voice starts off. When enabled on the Worker, both players can open **Voz cercana**
and opt in. Choose **Solo escuchar** to listen without microphone access. In
**Pulsar para hablar**, hold `M` or the microphone button to talk. **Detección de voz**
opens the mic automatically above a sound threshold, including loud background noise.
Voice pans left or right, fades with distance, sounds muffled through walls and
echoes in caves. It cuts out beyond 7 tiles or on different floors.

### Talk to Havenreach's villagers

In local exploration or the online duo, tap a villager or their name, or press `N` to approach the
nearest one. When you are one tile away with a clear line of sight, choose a
topic in the private dialogue. Use **Repetir frase** to hear the line again,
**Despedirme** to say goodbye or `Esc` to close.

| Villager | Surface tile (X, Y) | Topics |
| --- | --- | --- |
| Bran, merchant | (18, 16) | Equipment, loot and rumors |
| Maren, healer | (28, 17) | Injuries, your companion and her story |
| Aldren, cave guard | (21, 14) | The cave, the Magno and his watch |

As you approach within 4 tiles, you may hear a subtitled remark. Villagers
notice injuries, a recent dragon defeat and repeat visits during your session.
They offer advice only. Each has 14 scripted Spanish lines in a distinct
pregenerated synthetic voice. The browser plays static MP3s without using a
microphone, live AI or Cloudflare Realtime. The speaker button mutes all
villagers in this browser and keeps subtitles and player voice available.

### Cloudflare Workers

Create a Worker with the Cloudflare GitHub integration. Select only this repository,
keep existing repository grants, and disable previews for other branches.

| Setting | Value |
| --- | --- |
| Worker name | `rook-havenreach-duo` |
| Production branch | `feat/havenreach-explore` |
| Root directory | `client` |
| Node.js | 24, as pinned in `.nvmrc` |
| Build command | `npm run build:duo` |
| Deploy command | `npx wrangler deploy` |

The first deploy creates the SQLite-backed room binding through
[wrangler.jsonc](client/wrangler.jsonc). Keep the binding name, migration tag
and Worker name stable on subsequent releases. Use the assigned workers.dev
address. No custom domain, database credentials or repository secrets are required.
Pushes to the production branch trigger a new deployment once connected.
See [ADR 0014](docs/decisions/0014-exploration-duo.md) for the protocol and save rules.

### Enable voice on Cloudflare

Player voice uses Cloudflare Realtime SFU exclusively. If either Worker secret is
missing, player voice stays unavailable. Chat, NPC audio and gameplay continue.
There is no P2P fallback.

1. In the Cloudflare dashboard, open **Realtime → Serverless SFU** and
   [create an SFU app](https://developers.cloudflare.com/realtime/sfu/get-started/#create-an-sfu-app).
   Save the App ID and App Secret privately.
2. In **Workers & Pages → rook-havenreach-duo → Settings → Variables and Secrets**,
   [add two bindings of type Secret](https://developers.cloudflare.com/workers/configuration/secrets/).
   Set `SFU_APP_ID` to the App ID and `SFU_APP_SECRET` to the App Secret.
   Deploy the changes. Keep both values out of Git, build logs and `VITE_*` variables.
3. Rejoin the room from two HTTPS browser sessions and perform the live check below.

### Verify locally

From `client` with Node 24, run `npm ci` and `npm run dev:duo`.
With the server ready, run `npm run check:duo` from a second terminal in `client`.
The test uses a fresh room at `http://127.0.0.1:8787/`. To validate packaging without
publishing, run `npm run build:duo` and `npx wrangler deploy --dry-run`.

1. Use two independent browser profiles. Create a room in one and open its invitation
   in the other. A third profile should see a full room.
2. Press P as the priest and V as the warrior. Attack the western dragon.
   Use R and T to heal and protect the warrior. Check both players see the same kill.
3. Pick up the loot once. Verify the other player's pack is unchanged. Reload and
   confirm the same class and belongings. Use H and **Salir al inicio** to leave.
4. Test chat at each range and one step beyond it. Verify bubbles, the local log,
   mute and keyboard focus. With secrets absent, verify that chat still works and
   player voice controls are unavailable.
5. On the surface, approach each villager, check the subtitle and choose the same
   topic twice to hear alternating replies. Use the second profile to confirm
   private dialogue and independent choices. Check replay, mute across reloads,
   and captions with audio blocked. Repeat on a phone in portrait and landscape.

Run `npm test` in `client` for automated coverage. The SFU tests use simulated
responses. `npm run check:duo` exercises the room protocol without transmitting audio.

**Live SFU check.** Player voice was reported working on the deployed Worker.
Full two-device coverage across networks remains unverified. To repeat the check,
use two devices and headphones. Start with one listener and one speaker, then swap.
Check hold and release, automatic detection, denied mic access, mute and stereo movement. Cross
a wall, enter the cave and move from 7 to 8 tiles apart. Verify silence on separate
floors, after opt-out and after disconnect. Rejoin and confirm voice starts off.

## Play Havenreach locally

The default client opens a local exploration map with optional two-tab play. It does not require a server,
Docker, a login, or an account. Use Node 24.

```bash
cd client
npm ci
npm run dev
```

Open http://localhost:5173/ to walk. The server-backed game and its original local
combat exercise remain at http://localhost:5173/online.html. The online game still
requires the services described below. Its protocol and saved characters are unchanged.

| Action | Controls |
| --- | --- |
| Choose one avatar | Click its portrait or press 1–4 on the number row |
| Move a tile, or keep walking | Tap or hold WASD, arrow keys or the numeric keypad |
| Walk diagonally | Hold two directions, use Q/E/Z/C or use numpad 7/9/1/3 |
| Follow a route | Click or tap an open tile. Esc or movement input cancels the route |
| [Talk to villagers](#talk-to-havenreachs-villagers) | Press N for the nearest villager or tap a villager or their name |
| Use the stairs | V or click the entrance |
| Open the backpack | B or the backpack icon |
| Inspect blocked tiles | Click the coordinates or press G |
| Show controls | H or the question mark |

To check the scene, start at (23, 16, 0), press E then Z, and try all four portraits.
One avatar should remain on the original tile. Click the center of the bridge to the
east, then try to walk north through the rail. The character should turn and stay on
the bridge. Click the far bank to cross. Reload to reset the scene.

Run `npm test`, `npm run lint` and `npm run build` for both entry points.
`npm run build -- --mode explore` creates a static exploration-only build in `dist/`.
It omits the online entry, SignalR and the server's content directory.

### Practice combat

The dummy at (26, 14, 0) is the initial target. Tap it or a side target to attack
once, or choose a skill from the dock. The hero walks into range before striking.
Manual movement, a new destination, Escape and switching heroes cancel the approach.
Heals and shields apply to the current hero. Open the controls with H to pause.

| Character | Space | R | T | Y |
| --- | --- | --- | --- | --- |
| 1 · Guerrero | Corte | Curar | Torbellino | — |
| 2 · Sacerdote | Luz sacra | Sanación | Barrera | — |
| 3 · Mago | Arcano | Fuego | Hielo | Escudo |
| 4 · Arquera | Disparo | Lluvia | — | — |

- Select the warrior, press Space and wait for the dummy to hit back. R restores
  health. T hits the surrounding eight tiles. From (26, 15), all three targets take damage.
- The priest's barrier absorbs 32 damage. The mage's shield pays one mana per point
  of damage instead. Both last up to seven seconds. Ice delays the next reply by two seconds.
- From spawn, select the archer and press R. All three targets should lose health.
  The shot and arrow shower reach six tiles including diagonals. The shower covers
  a 3 × 3 square centered on the selected target.
- Only the central dummy hits back. It leaves at least 1 HP. Targets return three
  seconds after defeat. Health, mana and cooldowns are independent for each hero.
  Switching heroes cancels pending projectiles and incoming hits. Reloading resets practice.

Gameplay values and timings live in [training.ts](client/src/explore/training.ts).
The new abilities belong to the single-player client. The online protocol, character
records and multiplayer combat rules are unchanged.

### Dragon caverns

In this single-player prototype, press V or click the stairs at (23, 13) to walk to
them. The upper landing leads to (23, 17, −1) between the two caverns. Walk onto
the stairs at (23, 16, −1) or use **Subir** to return. A route targeting another
tile can pass over the stairs. The current character, shields and cooldowns follow
you. The inactive floor pauses, and projectiles stay on their floor.

| Lair | Hit points | Attack | Loot and harvesting |
| --- | --- | --- | --- |
| West · Dragón | 260 | 24 damage after a 950 ms warning | 38–75 gold, fang, possible sapphire. Skin for 3 scales and 1 hide. Carve for 2 hams. |
| East · Dragón magno | 440 | 38 damage after a 1.2 s warning, then 8 damage every 600 ms on burning tiles for 2.8 s | 120–200 gold, 3 fangs, 2 rubies and a heart. Skin for 5 red scales and 2 red hides. Carve for 4 hams. |

In both local and duo play, each dragon patrols its lair and pursues the nearest
visible player. Moving closer or dealing more damage can draw its attention.
**Tú** means the dragon is after you. **Aliado** means it is after your partner.
As the warrior, hit an adjacent dragon with **Torbellino** (T) to draw its
attention for 2.5 seconds. Breaking line of sight ends the taunt. From the stair
corridor, T approaches the dragon chasing your ally unless you already picked
another target. You can heal from the corridor, but you must enter the lair to attack.

1. In solo play, tap a dragon or its name in the top bar to walk into range and attack once.
   Repeat with Space or use the other skills. Step out of the marked cone.
   Once the warning appears, the cone stays fixed even if the dragon switches targets.
   Shields absorb damage. A lethal hit instantly restores all HP in the caves.
2. Click the corpse or **Botín**. The hero approaches within two tiles and opens
   both containers. Each hero carries two reusable knives. Tap **Desollar** and
   **Cortar carne** once each in either order, or click the knives in the pack.
   The harvested items appear on the corpse. Tap **Recoger todo** to transfer them
   into the open bag. An overflow stays in the corpse. After both harvests and
   emptying the corpse, use **Invocar** to fight again.
3. B toggles the selected hero's 16-slot backpack. Open a pouch for eight more
   slots. Drag or use **Mover o dividir** to choose a quantity and a slot. Drop
   onto a pouch to nest items or onto the back arrow to move up a level. The first
   Magno drops a pouch containing a sapphire and sometimes a sword or a crown.

The four packs and any unclaimed corpses share one browser-local save per origin.
Switching heroes changes the displayed backpack. A reload returns you to town and
resets live fights. Browser storage must be enabled to keep the loot after a reload.
There is no account sync. See [loot.ts](client/src/explore/loot.ts) for the drop
table and [dragons.ts](client/src/explore/dragons.ts) for the attack timings.

### Edit the exploration maps in Tiled

Open [havenreach.tmj](client/src/explore/world/havenreach.tmj) or
[caverns.tmj](client/src/explore/world/caverns.tmj) in Tiled 1.11.0. Keep each
map beside its external TSJ and PNG files (eight sets above and six below). Run `npm run dev`
from `client`, save the map and any edited tilesets, then reload the game. Vite imports
those files directly. The published game needs a new build to pick up local edits.

| Edit | Layer and tool |
| --- | --- |
| Extend the grass | Stamp or fill the `Pradera` layer with tiles from `grass`. |
| Paint a path, paving or water | On `Senderos`, `Adoquines` or `Agua`, pick the matching terrain in the Terrains panel and use the Terrain Brush. The corner rules select edges, bends and texture variants. |
| Move a house, tree or bridge | Use Select Objects in `Poblado`, `Bosque` or `Pasos`. Duplicate a placed object to preserve its scale, or insert a tile object from `landmarks`, `forest` or `details`. |
| Detail the shoreline or fields | Place tile objects in `Orillas` or `Flores y piedras`. |
| Move the training targets | On `Entrenamiento`, keep one dummy and the two boards from `practice`. Use 64 px objects with their bottom-center snapped to the middle of each tile’s lower edge. Update the training area checks in `client/tests/encounter.test.ts` if moved. |
| Move an entrance | Move the named point `StairsDown` or `StairsUp` on `Logica` onto reachable ground, separate from `Spawn`. The client draws the lit staircase relative to this point. |
| Move a dragon | Move the 32 × 32 blocked rectangle named `Dragon` or `Magno` on the cave map. Keep room for melee combat and the seven-tile fire cone. |
| Expand the caverns | Paint the five terrain layers from basalt to lava and ether using the Terrain Brush. Place cliffs, braziers and treasure as objects from `cave-relics`. |
| Move the start or a map boundary | Keep `Logica` visible. Move its single point named `Spawn` onto open ground, or adjust its four perimeter rectangles. These editor guides are invisible in play. |

To enlarge the world, use **Map → Resize Map**. Keep the upper-left anchor to retain
coordinates when extending east or south. Fill the new ground on `Pradera` and move
and extend the perimeter rectangles on `Logica`. Leave a one-cell margin on the east
and west and two cells on the north and south. Check the new region with G and run
`npm test`. If you intentionally move landmarks, update the corresponding route
destinations in `tests/havenreach.test.ts`.

The map starts at 48 × 32 cells on floor 0. Keep the orthogonal 32 × 32 px grid,
finite size and CSV tile data. Use individual tile layers without offsets, followed
by object layers. Use unrotated rectangles in the Tile Collision Editor. A rectangle
blocks a cell when it covers its center. The bridge and pier use a `passage` boolean
to open water beneath the deck. A barrel or rail still blocks the way. Terrain tiles
use the `blocked` boolean. Changing an object in Tiled moves its collision with it.

For a quick check, move the cabin on a copy of the map, save and press G in the game
using that copy. The former yard should open and the new footprint should darken.
Moving the bridge away from the river should close the crossing. See
[ADR 0013](docs/decisions/0013-exploration-tiled.md) for import and rendering details.

### Art and coordinates

The exploration map is separate from the multiplayer world. Coordinates are zero-based.
X increases eastward and Y increases southward. The center of a tile anchors the feet.
A straight step takes 200 ms and a diagonal takes 300 ms. Both adjacent sides of a
diagonal must be open. Clicking uses A* with the same rules.

- `src/explore/art/heroes.png` contains 60 transparent 56 × 56 frames in three columns
  (idle, left foot, right foot). Each hero has five rows facing S, SE, E, NE and N.
  Westward movement mirrors the corresponding frames. Hero order is warrior, priest,
  mage and archer. The portrait atlas uses that order in a 2 × 2 grid.
- The illustrations were generated for Project Rook. The four appearances share one
  local movement state. Changing appearance cancels the route after the current step.
  The scene does not write to the online world or save session progress.

---

## Current phase

**FASE 9.3 — Content audit and prerequisites.**

The quest line is now gated by an explicit `prerequisites` field on each
quest definition. A prerequisite is either:

- a `Door` reference — the named door must be unlocked before the quest
  can be accepted, or
- a `Quest` reference — the named quest must be completed first.

The Available tab in the Quest Log shows a 🔒 badge and a human-readable
reason for each locked quest, and the `[Accept]` button is disabled.

The `warden-seal` quest no longer requires a `bog-reed` from the
Sunken Ruins (a circular dependency that made the entire region
unreachable). The Warden now grants the `warden-letter` purely from
mine evidence, and the letter opens the Sunken Ruins for the
`final-passage` run.

`HavenreachContentTests` gained a graph-walk test
(`Every_quest_objective_item_source_is_reachable_from_spawn`) that fails
CI if any quest asks for an item that lives behind a door the player
cannot open at that point in the line. A second test
(`No_door_unlock_cycle_exists`) catches quests that depend (directly
or transitively) on a door they themselves unlock.

See [`docs/decisions/0012-fase-9-content-audit.md`](./docs/decisions/0012-fase-9-content-audit.md)
for the design and the previous
[`docs/decisions/0011-fase-9-2-ui-overhaul.md`](./docs/decisions/0011-fase-9-2-ui-overhaul.md)
and [`docs/decisions/0010-fase-9-1-sanctuary-and-minimap.md`](./docs/decisions/0010-fase-9-1-sanctuary-and-minimap.md)
for the earlier FASE 9 work.

---

## Prerequisites

- .NET 10 SDK
- Node.js 22+ and npm
- Docker (only needed for PostgreSQL and integration tests starting in FASE 5)

---

## Repository layout

```
project-rook/
├ AGENTS.md  PRD.md  PLAN.md  README.md
├ Makefile                  # all local commands
├ docker-compose.yml        # PostgreSQL dependency
├ .editorconfig  .gitignore
├ content/                  # game content (items, creatures, loot, maps, spawns)
├ docs/decisions/           # ADRs
├ client/                   # Phaser 3 + TypeScript + Vite + Vitest
└ server/                   # .NET 10 + ASP.NET Core + SignalR + EF Core + xUnit
    ├ ProjectRook.slnx
    ├ src/
    │  ├ ProjectRook.Api/           # HTTP, SignalR, game loop, save loop
    │  ├ ProjectRook.Domain/        # movement, chat, interest area, account/character POCOs
    │  ├ ProjectRook.Game/          # combat, inventory, creatures, corpses, loot
    │  └ ProjectRook.Infrastructure/ # EF Core, Npgsql, auth, character services, migrations
    └ tests/
       ├ ProjectRook.UnitTests/         # in-memory EF Core, no Docker required
       └ ProjectRook.IntegrationTests/ # Testcontainers, requires Docker
```

---

## Setup

```bash
# from the repository root
make client-install
make server-restore
make docker-up            # starts PostgreSQL via Docker Compose
```

The server runs EF Core migrations on startup against the database defined in
`server/src/ProjectRook.Api/appsettings.json` (`ConnectionStrings:Postgres`).

To stop PostgreSQL:

```bash
make docker-down
```

---

## Commands

All commands are exposed through the root `Makefile`.

### Client

| Command | Description |
| --- | --- |
| `make client-install` | Install client dependencies |
| `make client-dev` | Start the Vite dev server (http://localhost:5173) |
| `make client-test` | Run Vitest (unit tests) |
| `make client-lint` | Run ESLint |
| `make client-build` | Type-check and build the client for production |

### Server

| Command | Description |
| --- | --- |
| `make server-restore` | `dotnet restore` the solution |
| `make server-build` | Build the solution (warnings as errors) |
| `make server-test` | Run xUnit unit tests (no Docker required) |
| `make server-integration-test` | Run Testcontainers integration tests (requires Docker) |
| `make server-run` | Run the API server (http://localhost:5115) |

### Docker

| Command | Description |
| --- | --- |
| `make docker-up` | Start PostgreSQL |
| `make docker-down` | Stop PostgreSQL |
| `make docker-logs` | Tail PostgreSQL logs |

### Database

| Command | Description |
| --- | --- |
| `make db-migrate` | Apply EF Core migrations |
| `make db-migration-add name=<Name>` | Add a new migration |

### Full verification

```bash
make verify
```

Runs client install, lint, test, build, then server build and test (unit tests only).
For full verification including integration tests, run `make server-integration-test`
after `make docker-up`.

---

## Manual verification (FASE 9.3)

1. Start PostgreSQL: `make docker-up` — it listens on `localhost:5432`.
2. Start the server: `make server-run` — it listens on `http://localhost:5115`,
   logs `[ProjectRook] Debug:Invincible = True (env=Development)` so you
   can test without dying.
3. Start the client: `make client-dev` — Vite serves on `http://localhost:5173`.
4. Open `http://localhost:5173/online.html`. Register and enter the world. The
   welcome banner greets you; press **Dismiss**.
5. **Diablo-style HUD check:**
   - The **HP and XP orbs** are at the bottom-center, just left of
     center, with a "Lv 1" badge and the area name (Harbor Village)
     below. The HP bar is thicker than the XP bar.
   - The **minimap** is in the top-right corner. The **skill bar**
     sits at the bottom-center with five slots (⚔ Lv 1, 🪓 —,
     🏏 —, 🏹 —, 🛡 —).
   - The **floating action buttons** (Inv, Quests, Skills) are on
     the right edge, vertically centered.
6. **Quest Log tabs:**
   - Click the **Quests** button on the right edge (or press `Q`).
     The panel slides in on the right side.
   - The **Active** tab shows "No active quests." with a counter
     `0` and a hint that walks up to an NPC to see what they offer.
   - Walk up to the **Harbor Keeper** (press `E` to talk, or click
     him). The Active tab is still empty but the Available tab
     now lists all 4 of his quests (Cellar Infestation, Rat
     Catcher, Boar Trouble, Spider's Web).
7. **Locked quests (FASE 9.3):**
   - On a brand-new character, `Cellar Infestation` is the only
     Harbor Keeper quest without a 🔒 badge; its `[Accept]` button
     is enabled.
   - `Rat Catcher` and `Spider's Web` show a 🔒 badge with the
     reason *"The Old Cellars are sealed. Clear the Cellar
     Infestation to open them."* and the `[Accept]` button is
     disabled.
   - The Hunter's `Wolf Hunt` and `Bear Skin`, and the Foreman's
     `Lost Pickaxe`, explicitly list `mine-door` as a prerequisite. That door
     starts unlocked, so these quests are available once you reach their
     respective NPCs. `The Final Passage` remains locked until
     `The Warden's Seal` is complete.
8. **Accept a specific quest by id:** in the Harbor Keeper's
   dialog, type `quests`. The dialog replies with the list of
   available quests and their ids. Then type
   `accept cellar-infestation`. The dialog accepts that
   specific quest.
9. **Accept from the Available tab:** click `[Accept]` next to
   `Cellar Infestation` in the Quest Log. The tab automatically
   switches back to **Active**, the new quest appears there, and
   the Available counter drops to `3`. The two locked quests
   stay locked.
10. **Continue the play-through:**
    - Fight Cave Beetles and Wild Boars in the Greenfields for
      5 Beetle Shells; deliver to the Harbor Keeper; the Old
      Cellar door opens.
    - Open the Quest Log: `Rat Catcher` and `Spider's Web` lose
      their 🔒 badge, their `[Accept]` buttons re-enable.
      Accept `Spider's Web` from the tab (or with
      `accept spider-web` in the dialog).
    - Walk into the Old Cellars, fight Cellar Spiders, gather
      6 silk, deliver to the Harbor Keeper.
    - Cross the Northwood to the Hunter, accept `Wolf Hunt`
      with `accept wolf-hunt`, then `accept bear-skin` after.
    - Cross the Abandoned Mine, accept `Lost Pickaxe` from the
      Foreman.
    - Back in town, accept `The Warden's Seal` from the Warden
      (a troll tooth and three skeleton bones; the bog reed is
      no longer required).
    - Deliver the seal: the Warden's Letter is yours and the
      Sunken Ruins door opens.
    - Push into the Sunken Ruins, defeat the Tidal Revenant for
      the Revenant Shard. Walk to the Sage and accept
      `The Final Passage` (the Available tab no longer shows it
      as 🔒 once Warden-Seal is done). Turn it in with the Shard
      and the Warden's Letter.
11. **Skill bar updates:** after several kills, the sword slot
    in the skill bar (`⚔ Lv N`) increments. Each successful
    attack refreshes the progress bar at the bottom of the slot.
12. **HP orb updates:** take damage (if not in invincible mode)
    or watch the orb update when the invincible echo fires
    (the bar stays full but the floating damage number still
    appears above your head).
13. **Floating buttons track modal state:** click **Quests** to
    open the Quest Log; the button gets a highlighted border
    and tinted background. Click it again (or press `Q`) and
    the panel closes; the highlight clears.
14. **Door check:** the minimap's door legend dot is gold for
    locked doors and amber for unlocked. Walk to a locked
    door to confirm it is gold; complete the unlock quest to
    confirm it flips to amber.
15. **Bank:** walk to the Banker, type `bank`, then click or drag an item
    between the backpack and vault. Disconnect and reconnect to confirm the
    bank contents persist.
16. **Persistence:** disconnect, stop the server, restart it,
    log back in. All progress (XP, level, skills, inventory,
    quest log, equipped gear, letter) is preserved.
17. **Tutorial:** log in with a brand-new account, dismiss the
    banner once, log out, log back in. The banner shows again
    on the next `EnterWorld`.
18. **Smooth movement:** hold an arrow key or `W`/`A`/`S`/`D` and confirm the
    local player travels continuously between tile centers at five tiles per
    second. Open a second browser session to confirm remote players and
    creatures interpolate between tiles. Walk into a wall or locked door to
    confirm the predicted step returns to the last accepted tile.

To wipe local progress: `docker compose down -v && make docker-up`.

---

## REST API

The authentication and character management endpoints are plain HTTP JSON
(unrelated to the realtime game loop, per PLAN §3.3).

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/accounts/register` | — | Create a new account. Returns `{ accountId, displayName, token, expiresAt }`. |
| `POST` | `/api/accounts/login` | — | Authenticate, returns a new session token. |
| `POST` | `/api/accounts/logout` | Bearer | Revoke the current session token. |
| `GET` | `/api/characters` | Bearer | List the caller's characters. |
| `POST` | `/api/characters` | Bearer | Create a new character for the caller. |
| `GET` | `/api/characters/{id}` | Bearer | Get one character. |
| `DELETE` | `/api/characters/{id}` | Bearer | Delete a character. |

`GET /health` is a plain HTTP health check, independent of SignalR and the
database. The realtime hub at `/gamehub` requires a valid `access_token` query
parameter (the same token returned by login).

---

## Architecture notes

- **Server authority.** The server owns canonical game state. The client only sends
  intents and renders snapshots/events (PRD §5.3, AGENTS.md §5.1).
- **Realtime transport.** SignalR hub at `/gamehub` with automatic reconnect. See
  [`docs/decisions/0001-realtime-transport-signalr.md`](./docs/decisions/0001-realtime-transport-signalr.md).
- **Movement presentation.** Players travel one server-authoritative orthogonal tile
  every 200 ms. The local client animates a predicted step immediately and snaps
  back only when the server rejects it; remote players and creatures interpolate
  authoritative tile events. Creature movement cooldowns remain content-driven.
- **Auth.** REST for register/login/character management; opaque session token
  (`sess-{guid}`) stored server-side; PBKDF2-HMAC-SHA256 password hashing
  (100k iterations, 16-byte salt, 32-byte derived key). See
  [`docs/decisions/0005-accounts-and-persistence.md`](./docs/decisions/0005-accounts-and-persistence.md).
- **Health.** `GET /health` is a plain HTTP ASP.NET Core health check, independent of
  SignalR and the database, so it can be used by orchestration without spinning up
  a full hub client.
- **Port.** The server listens on port 5115 (not 5000) to avoid a conflict with macOS
  ControlCenter (AirTunes) which listens on port 5000 by default.
- **Modular monolith.** Only the projects the current phase needs exist. Domain, Game,
  Infrastructure and Contracts projects are added when their phases require them.
- **Persistence.** PostgreSQL via EF Core 10. Inventory/equipment stored as JSON
  columns (`equipment_json`, `backpack_json`) — see ADR 0005 for why.
- **Bank.** Each character has a persisted vault accessible from the Banker. It
  uses the same item-stack model as the backpack and automatically consolidates
  coin denominations when funds are deposited.
- **Save strategy.** Save on disconnect, plus a periodic `CharacterSaveService`
  (default 30s) that flushes dirty sessions. The game loop never touches the database.
- **One session per character.** `SessionStore.IsCharacterActive` rejects a second
  concurrent `EnterWorld` for the same character.
- **Content-driven world.** Creatures, items, NPCs, shops, quests, doors, and
  spawns are all loaded from `content/` at startup. The starter island is a
  single 40×35 Tiled map; each adventure area has its own spawn file under
  `content/spawns/`. See
  [`docs/decisions/0009-havenreach-content.md`](./docs/decisions/0009-havenreach-content.md).
- **Doors by default.** `DoorManager` accepts an `initiallyUnlocked` list at
  construction. `Program.cs` passes `mine-door` so the mid-game loop is open
  from the start; `old-cellar-door` and `ruins-door` are unlocked by their
  respective quests. Door state is in-memory; a server restart resets it.
