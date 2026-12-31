# Project Rook — Agent Instructions

## 1. Project mission

Project Rook is a browser-based, tile-based 2D MMORPG inspired by the design principles of classic MMORPG starter islands.

The first product milestone is the original starter island **Havenreach**, playable from level 1 through level 8.

This is not a pixel-perfect recreation of Tibia or Rookgaard.

Never copy proprietary:

- Maps.
- Sprites.
- Sounds.
- Dialogues.
- Quest text.
- NPC names.
- Distinctive creature names.
- Logos.
- Interface artwork.
- Extracted client files.

Use original content and project-owned placeholders.

---

## 2. Required reading

Before modifying code:

1. Read `PRD.md`.
2. Read `PLAN.md`.
3. Read the current repository structure.
4. Determine the currently active phase.
5. Inspect existing tests and conventions.
6. State which phase you are implementing.
7. For changes to gameplay, state or networking, apply the shared-world review in §5.6 to the affected feature.

`PRD.md` defines product requirements.

`PLAN.md` defines implementation order and phase boundaries.

When they conflict:

1. Explicit user instruction wins.
2. `PRD.md` wins for product behavior.
3. `PLAN.md` wins for implementation sequence.
4. Existing tested behavior wins when neither document is explicit.
5. Ask only when the ambiguity would cause destructive or incompatible work.

---

## 3. Work one phase at a time

Never implement functionality belonging to a later phase unless it is strictly required by the current phase.

For every task:

- Identify the active phase.
- Restate its acceptance criteria.
- Create a small implementation plan.
- Inspect relevant existing code.
- Implement the smallest complete vertical slice.
- Run focused tests.
- Run the complete relevant test suite.
- Provide manual testing instructions.
- Stop after the current phase.

Do not continue automatically into the next phase.

Do not mark a phase complete when:

- Tests are failing.
- Acceptance criteria are unmet.
- The system cannot be run.
- Manual verification steps are missing.
- Important behavior exists only as TODOs.
- Future-phase code was added unnecessarily.

---

## 4. Technical stack

### Client

- TypeScript.
- Phaser 3.
- Vite.
- Vitest.
- HTML and CSS for application panels when appropriate.

### Server

- .NET 10.
- ASP.NET Core.
- SignalR.
- EF Core.
- PostgreSQL.
- xUnit.
- FluentAssertions.

The [online duo playtest](docs/decisions/0014-exploration-duo.md) runs a separate TypeScript simulation using Cloudflare Workers, WebSockets and SQLite-backed Durable Objects. Its room saves and browser access keys are scoped to that playtest. Keep them separate from the .NET server's accounts and character data until a migration is explicitly planned.

### Infrastructure

- Docker Compose for local dependencies.
- Monorepo.
- Modular monolith.
- One deployable game server during the MVP.

Do not introduce without explicit approval:

- Microservices.
- Kafka.
- Kubernetes.
- Event sourcing.
- CQRS frameworks.
- Redis as a mandatory dependency.
- Distributed transactions.
- Multiple databases.
- Premature cloud infrastructure.

Patterns are allowed only when they solve a current requirement.

---

## 5. Architecture principles

### 5.1 Server authority

The server owns the canonical game state.

The client must never determine:

- Valid position.
- Damage.
- Hit success.
- Experience.
- Loot.
- Inventory ownership.
- Quest completion.
- Prices.
- Money.
- Death.
- Respawn.
- Skill progression.

Treat every client message as untrusted input.

### 5.2 Separation of concerns

The domain and game simulation must not depend directly on:

- SignalR.
- WebSocket connections and Cloudflare runtime APIs.
- Entity Framework.
- HTTP.
- Phaser.
- UI components.

Adapters may translate external messages into application commands and domain operations.

### 5.3 Game loop isolation

The game loop must:

- Be explicit.
- Be testable.
- Avoid blocking work.
- Avoid database access on every tick.
- Avoid network implementation details.
- Process bounded work per tick.

### 5.4 Content-driven design

Prefer data definitions for:

- Items.
- Creatures.
- Loot.
- Spawns.
- NPC.
- Shops.
- Dialogues.
- Quests.
- Experience tables.

Do not build a generic content engine before the current phase requires one.

Start with the simplest format that supports validation and tests.

### 5.5 Modular monolith

Organize behavior by cohesive modules, but avoid meaningless layers and excessive abstractions.

A new interface is justified when:

- There are multiple implementations.
- It isolates infrastructure.
- It creates a useful test seam.
- The domain requires a boundary.

Do not create interfaces for every class by default.

### 5.6 Shared world compatibility

Design new gameplay rules for **one persistent Havenreach**. Read [PRD §21](PRD.md#21-multijugador) for player expectations and [PLAN §3.4](PLAN.md#34-evolución-hacia-un-mundo-compartido) for the transition. Keep the current two-seat limit, invitation flow and saved games working in the duo playtest.

Apply these questions to the feature being changed.

| Question | Development rule |
| --- | --- |
| Who acts and who is affected? | Identify participants and targets by stable entity IDs. Resolve the actor from the authenticated session or validated playtest seat. Keep host, guest, seat numbers and single-peer assumptions inside the duo mode. |
| Who owns the state? | Separate account, character, connection and world identity. Keep inventory and progress per character. A group is an optional relationship. Neither the host nor a group owns the world. |
| What happens if a third character arrives? | All observers see the same state for each creature, spawn, NPC or ground container. Validate targeting, range, ownership and loot eligibility on the server. Resolve simultaneous actions and retries without duplicating deaths, rewards or transfers. |
| Who needs the update? | Filter by zone, floor and proximity on the server. Send visible entities on entry or resync, then changes and removals. Send private state only to authorized recipients. |
| What survives a disconnect? | Keep confirmed progress independent of the socket. Recover the same character and resync the surroundings. Distinguish durable changes from transient actions and effects. |

Keep rules independent of the transport and storage provider. Apply the smallest relevant change. Leave unrelated duo code intact. A future capacity target alone does not justify a new framework, migration, service, paid resource or distributed simulation.

### 5.7 World scale and stairs

Follow [PRD §24.1](PRD.md#241-escala-visual-y-escaleras) and [PLAN §3.5](PLAN.md#35-escala-y-transiciones-entre-pisos) when changing exploration maps, art, controls or camera behavior.

- Use the same 32 × 32 world grid across floors. Derive camera zoom from the viewport and the local preference in `zoom.ts`. Pan when needed to frame combat. Keep zoom out of movement, hit ranges, server visibility, shared state and saved characters.
- Use `heroImage` in `frames.ts` for every player. Anchor feet to the tile center. Compare visible proportions and transparent padding when importing art. Keep stairs aligned to a common threshold, silhouette and hit area in `stairway.ts`. Use lighting and direction cues to distinguish the two ends.
- Derive `world.landing` from the destination stair marker and its facing. Validate the step and adjacent landing against terrain. Reserve `world.spawn` for spawning. Use the same landing rule for local and authoritative transitions, including followers. Keep confirmed positions when reconnecting within the active room’s grace period.
- Cover changes with regression tests and the visual round trip in PLAN §3.5. Compare like-sized windows at the same zoom and check both players independently before deploying.

### 5.8 Local chat and proximity voice

Follow [PRD §22](PRD.md#22-chat-y-voz-de-proximidad) and [PLAN §3.7](PLAN.md#37-chat-y-voz-de-proximidad) for the online duo. Keep these channels transient and independent of the .NET server.

- Derive identity and recipients on the server from authenticated seats, confirmed tiles, the same floor and Chebyshev distance. Use whisper 2, say 7 and shout 14. Sanitize plain text and limit each seat to 200 characters per 500 ms. Keep speech bubbles, a temporary chat log and system messages on the client. Suppress game shortcuts while typing.
- Start voice off. Require both players to opt in within 7 tiles. Support listen-only without mic access, push-to-talk while holding `M` or the touch button, and sound-gated automatic transmission. Revoke links on range exit, floor change, opt-out, socket replacement or disconnect. Reject stale signals.
- Route player voice exclusively through Cloudflare Realtime SFU. Never use P2P or carry audio on the game socket. Keep player voice unavailable if either Worker secret (`SFU_APP_ID`, `SFU_APP_SECRET`) is missing. Keep both out of Git and `VITE_*`. Exclude chat content, audio and signaling from logs and saves.
- Pan in stereo by horizontal offset. Use full gain at 1–2 tiles, then 0.85, 0.70, 0.50, 0.30 and 0.15 at 3–7 tiles. Apply a low-pass filter and multiply gain by 0.35 through walls. Add subtle cave echo. Test the cutoff separately from playback effects.
- For the shared world, select recipients by entity ID and server-side area of interest. Bound SFU subscriptions per listener and measure dense areas. Keep pair-specific logic in duo mode.

### 5.9 Scripted NPC dialogue and voices

Follow [PRD §17.2](PRD.md#172-habitantes-de-havenreach), [PRD §22.2](PRD.md#222-conversaciones-con-npc) and [PLAN §3.7](PLAN.md#37-chat-y-voz-de-proximidad) for phase 10 exploration. Reuse the same rules in local play and the online duo. Keep this feature separate from .NET quests, shops and keyword dialogue.

- Use stable IDs in `villagers.json` and surface markers in `world/havenreach.tmj`. Keep Bran (`bran`), Maren (`maren`) and Aldren (`guardian`) consistent across the map, portraits, scripts and audio. Anchor the three 56 × 56 frames (idle, blink, speaking) per character like the heroes.
- Treat new blocked markers as a save compatibility change. Verify legacy piles on those tiles can move intact to reachable empty ground and survive a reload. Keep normal drop validation in force.
- In the duo, wait for `npc-ready` after `welcome.npcs` before sending cues. Keep one transient dialogue state per connection. Resolve the visitor from the validated seat. Check the confirmed floor, line of sight, Chebyshev distance and allowed action on the Worker. Send only the speaker and line IDs to that listener. Never broadcast dialogue or save visit counters with character progress.
- Trigger ambient lines on approach within 4 tiles. Allow one speaker at a time, 45 seconds between ambient lines from the same speaker and a 10-second quiet period per listener. Suspend ambient lines during dialogue. Require adjacency for every exchange and close on range exit, floor change or disconnect.
- Keep personality deterministic. Use the visitor's HP at or below 50% first, any dragon awaiting respawn second, then visit history. Alternate two replies per topic. Dialogue cannot trade, heal, advance quests or grant rewards.
- Pair each Spanish subtitle with a pregenerated MP3 in the character's own synthetic voice at `art/voices/<id>-<line>.mp3`. Keep all 14 lines per speaker usable as text if audio fails. Replay locally and persist `project-rook.explore.villager-muted` independently of player voice. Never require SFU, microphone access, speech recognition or live AI for NPC playback. Never transcribe ambient speech.
- Test both seats, forged actions, cooldowns, context priority, reconnection and playback without SFU. Check tap targets, keyboard focus, subtitles and portraits on desktop and both mobile orientations. Future speech input must be explicitly directed to the NPC and retain a text option. Require player confirmation and server validation for purchases and quest changes.

### 5.10 Exploration movement and frame timing

Follow [PRD §9.3](PRD.md#93-respuesta-al-movimiento-en-havenreach), [PRD §26.1](PRD.md#261-rendimiento-inicial) and [PLAN §3.8](PLAN.md#38-fluidez-y-respuesta-al-movimiento) when changing input, synchronization, rendering or performance diagnostics.

- Keep the server authoritative. Use confirmed tiles for interactions, visibility, combat, proximity and saves. Allow 26 ms to combine two keys into one diagonal from rest. Preserve closed corners, boots and 200 ms cardinal / 300 ms diagonal base steps.
- In duo mode, wait for the first accepted step. Interpolate the local hero and camera together with `WalkView` and `motion.stepMs` up to the reserved tile. Finish each step before turning. Never rewind on a timeout, late sample, repeated click or key release. Hold the last pose on disconnect and resume from the next snapshot. Reset on floor changes.
- Keep optional `seq` and private `ack` scoped to one connection. Acknowledge blocked commands and preserve `continuing` for compatibility. Neither field reserves a step.
- Show ping automatically in online games. Probe every 2 s while the tab is visible and only when the room advertises support. Keep echoes private and outside the simulation. F3 or H → Monitor toggles FPS and P95 independently of ping.
- Target 60 FPS (16.7 ms per frame) on the display clock. Keep simulation timing independent. Bound terrain caches and preserve depth order, dragon articulation and camera scale. For a shared world, bound visible work by the server's area of interest and local map sectors.
- Before deploying, repeat the floor and performance checks in PLAN §§3.5 and 3.8. Report FPS, p95 frame intervals, input-to-motion delay and RTT separately. Identify hardware, viewport, browser, rendering mode and simulated latency.

### 5.11 Exploration professions

Follow [PRD §15.4](PRD.md#154-oficios-de-havenreach) and [PLAN §3.9](PLAN.md#39-oficios-en-la-exploración) for phase 10 local exploration and online rooms. The pilot covers Minería, Peletería, Pesca and Cocina. Keep its saves separate from .NET characters and the legacy hosted inventory service.

- Keep stable site, profession and item IDs. Define timings, ranks, ingredients, rewards and food effects in `trades.ts`. Resolve transient jobs by simulation ID in `TradeSession`. Preserve permanent tools for every hero, including old saves, dropped packs and full inventories. Keep progress, hook upgrades and meal deadlines private to each character. Store each vein once per world.
- Validate the confirmed floor, cardinal adjacency, movement, current hero, inventory revision, rank and capacity on the server. Reserve one job per actor and one actor per gathering site. Release on movement, damage, hero or floor change, socket replacement, cancellation or disconnect. Commit the entire reward, ingredient cost, charge and progression together. Keep the original state if the output only partially fits.
- Keep the `welcome.trades` and `trade-ready` handshake. Use server time for bites, expiry and regeneration. Send occupation changes to observers and private job details to their owner. Keep jobs out of motion frames and saves. Derive respawns from deadlines without periodic writes. For a shared world, apply §5.6 to the recipients of each site change.
- Verify `O`, the inventory button and direct map taps. Route across floors via the existing stairs and wait for the player to choose the action on arrival. Preserve map collision, pickup and drop behavior. Cover old saves, nested bags, competition, duplicate requests, interrupts, fishing with latency and food expiry. Repeat the visual and timing checks in PLAN §§3.5, 3.8 and 3.9.
- Leave Herrería, Sastrería, Herboristería, Alquimia and Carpintería for separately approved extensions. Revisit material sources, station placement, progression and save compatibility before adding recipes or new resource sites.

---

## 6. Repository conventions

Expected structure:

```txt
client/
server/
content/
docs/
```

### Client naming

- Files and folders: `kebab-case` unless framework convention says otherwise.
- Classes and types: `PascalCase`.
- Functions and variables: `camelCase`.
- Constants: use descriptive names.
- Avoid default exports unless required by a library convention.

### C# naming

Follow standard .NET conventions:

- Types and public members: `PascalCase`.
- Parameters and locals: `camelCase`.
- Private fields: `_camelCase`.
- Async methods: `Async` suffix.
- One primary type per file where practical.
- Nullable reference types enabled.
- Warnings treated seriously.

### Contracts

Network contracts must:

- Be explicit.
- Be versionable.
- Avoid exposing persistence entities.
- Use stable identifiers.
- Validate all input.
- Distinguish commands, events and snapshots.

Do not share domain entities directly with the TypeScript client.

---

## 7. Code quality rules

Write code that is:

- Clear.
- Small.
- Testable.
- Explicit.
- Consistent with existing conventions.

Avoid:

- Clever code.
- Hidden side effects.
- Global mutable state.
- Static service locators.
- Large god classes.
- Deep inheritance hierarchies.
- Premature generic frameworks.
- Broad catch blocks that swallow errors.
- Magic strings for important domain concepts.
- Unexplained magic numbers.
- Copy-pasted game rules.

Centralize formulas and game rules.

Prefer composition over inheritance.

Comments should explain why, not repeat what the code says.

---

## 8. Testing rules

Every domain rule must have deterministic tests.

### Required tests by category

Shared-world behavior, when affected:

- Exercise the domain rule with a third actor or observer where the rule supports multiple participants. Keep the separate duo test that rejects a third seat.
- Check entry, movement, exit and resync at visibility boundaries, including floor changes where supported.
- For contested actions, verify a single outcome, consistent nearby views and private inventories. Retry after reconnect and check that the reward cannot be claimed twice.
- When changing persistence, cover the last player leaving and the next one returning after a restart.

Movement:

- Valid movement.
- Blocked tile.
- Map boundary.
- Invalid coordinates.
- Movement cooldown.

Combat:

- Range validation.
- Cooldown.
- Damage boundaries.
- Death only once.
- Experience only once.
- Invalid target.
- Dead target.

Inventory:

- Valid move.
- Invalid slot.
- Stack merge.
- Stack split.
- Container capacity.
- Ownership validation.
- Duplicate prevention.
- Container cycle prevention.

Persistence:

- Save and reload.
- Transaction rollback.
- Concurrent modification where relevant.
- Migration from an empty database.

Quests:

- Valid state transitions.
- Invalid transitions.
- Required items.
- Reward only once.
- Persistence.

Do not make tests depend on real-time delays when a clock abstraction can be used.

Do not use random values in tests without a deterministic seed or injected random source.

---

## 9. Security and integrity

Always validate:

- Session identity.
- Character ownership.
- Connection state.
- Target existence.
- Distance.
- Cooldowns.
- Item ownership.
- Container ownership.
- Quantity.
- Currency.
- Quest state.
- Tile validity.

Never trust:

- Client coordinates.
- Client damage.
- Client item attributes.
- Client prices.
- Client experience.
- Client cooldown completion.
- Client ownership claims.

Use database transactions for operations that exchange value, such as:

- Buying.
- Selling.
- Quest item consumption and reward.
- Character creation when uniqueness matters.

Do not log:

- Passwords.
- Authentication tokens.
- Secrets.
- Sensitive connection strings.

---

## 10. Error handling

Expected domain failures should use explicit results or typed errors.

Examples:

- Movement blocked.
- Target out of range.
- Item not found.
- Container full.
- Insufficient money.
- Quest requirements not met.

Unexpected failures should:

- Be logged with context.
- Return a safe generic response.
- Not expose stack traces to the client.
- Not terminate the game loop when recovery is possible.

Client-facing errors must be understandable.

---

## 11. Performance rules

Do not optimize speculatively, but avoid obvious scaling problems.

Do not:

- Query the database per player per tick.
- Broadcast every event to every connection.
- Serialize the complete world after every action.
- Allocate large temporary collections inside hot loops.
- Load all historical records into memory.

Start with a simple server-side area of interest. Measure the cost of filtering and sending updates with players spread out and crowded together before introducing a spatial index or splitting the simulation.

Use the [capacity scenarios in PLAN.md](PLAN.md#pruebas-de-capacidad) when evaluating scale. Report the environment, population **per world** and workload. The local MVP target is 20 concurrent players and 100 active creatures. The 50 and 100+ player milestones remain future validation targets. Never claim shared-world capacity from the sum of independent rooms.

Measure before introducing caches.

---

## 12. Database rules

When persistence is introduced:

- Use PostgreSQL.
- Use EF Core migrations.
- Commit migrations.
- Use UTC timestamps.
- Use optimistic concurrency where appropriate.
- Keep persistence models separate from network contracts.
- Avoid lazy loading.
- Avoid hidden database queries.
- Review generated SQL for important operations.
- Use Testcontainers for integration tests.

Do not add PostgreSQL before the phase that requires persistence.

---

## 13. Content rules

All content IDs must be stable and unique.

Content files must be validated at startup.

A malformed definition should produce a useful error containing:

- File.
- Entity ID.
- Invalid field.
- Expected constraint.

Do not silently skip invalid content.

Placeholder assets must:

- Be original.
- Be clearly marked as placeholders.
- Have known licensing.
- Be easy to replace.

---

## 14. Documentation rules

Update documentation when changing:

- Startup commands.
- Environment variables.
- Architecture.
- Network contracts.
- Content format.
- Database schema.
- Phase acceptance criteria.
- Manual testing procedures.

Create an ADR for decisions with significant architectural consequences.

Do not create documentation files that duplicate existing documentation without adding value.

---

## 15. Commands

Use repository commands once they exist.

Expected command categories:

```txt
Client install
Client dev
Client test
Client lint
Client build

Server restore
Server build
Server test
Server run

Docker dependencies up
Docker dependencies down

Full verification
```

When creating the repository, expose clear root-level commands through a `Makefile`, task runner or documented scripts.

Do not assume a command succeeded. Inspect its result.

---

## 16. Git behavior

Do not:

- Rewrite history.
- Force push.
- Delete unrelated files.
- Revert user changes.
- Commit secrets.
- Commit generated build output.
- Make broad formatting changes unrelated to the task.

Keep changes scoped to the active phase.

Use meaningful commit boundaries when the user asks for commits.

---

## 17. Completion report

At the end of each task, report:

### Active phase

Name and number of the phase.

### Implemented

Concrete behaviors completed.

### Files changed

Important files and why they changed.

### Verification

Commands run and their results.

### Manual test

Exact steps the user should follow.

### Acceptance criteria

Mark each criterion:

```txt
PASS
FAIL
NOT TESTED
```

### Known limitations

Only actual known limitations.

### Scope check

Explicitly state whether any future-phase functionality was introduced.

### Next phase

Name the next phase, but do not begin it.

---

## 18. Continuing work

Use the current request, [README](README.md), [PLAN §8](PLAN.md#8-cómo-retomar-el-trabajo) and applicable decisions to identify the relevant mode and phase. Phase 0 describes the original bootstrap. The online duo is a phase 10 external playtest with its own acceptance checks.

Before finishing a relevant change, check §5.6 and report any remaining two-player assumption that affects the feature. Preserve the playtest contract until a replacement is requested. Keep implementation of the shared world and infrastructure changes scoped to their own approved work.
