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

Use simple areas of interest when multiplayer visibility is introduced.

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

## 18. Current instruction

Start with:

```txt
FASE 0 — Walking Skeleton
```

Do not implement:

- Movement.
- Maps.
- Characters.
- Combat.
- Items.
- PostgreSQL.
- Quests.

The first deliverable is only a working client-server skeleton with health status, SignalR connection, tests and documented startup commands.
