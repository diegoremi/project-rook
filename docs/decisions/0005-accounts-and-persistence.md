# ADR 0005 — Accounts, characters, and persistence model

## Status

Accepted — 2026-06-18

## Context

FASE 5 introduces the first persistence layer for Project Rook. Up to FASE 4 every
piece of player state lived in process memory inside `SessionStore` and
`GuestSession` (positions, health, experience, inventory, equipment). A server
restart wiped everything, and there was no concept of identity beyond a
per-connection `player-{guid}`.

We need:

- A persisted identity (account) so progress survives restarts and reconnects.
- A persisted character (avatar) bound to an account, with a unique name.
- Secure password storage (no plain text, no homegrown hash).
- An authentication token for the realtime channel that does not require
  shipping cookies or a separate front-end identity provider.
- Inventory/equipment as a first-class persisted concept, with a schema simple
  enough to evolve in later phases.
- Periodic and on-disconnect save so a sudden process kill does not corrupt
  state.
- A migration story so the database can be built from an empty server.

The PLAN also fixes a few rules we must respect (PRD §23, AGENTS.md §9, §12):

- No per-tick database access — saves must be aggregated.
- No plain text passwords.
- Persistence entities must not leak to the wire as EF-mapped objects.
- One active connection per character (initially).
- Use PostgreSQL + EF Core.

## Decision

### 1. Layering

Add a new project `ProjectRook.Infrastructure` that owns the persistence and
security concerns:

- `RookDbContext` (EF Core, PostgreSQL via Npgsql).
- `Persistence/Configurations/*` (Fluent API entity configurations).
- `Security/Pbkdf2PasswordHasher` (PBKDF2-HMAC-SHA256, 100k iterations,
  per-password random 16-byte salt, 32-byte derived key).
- `Auth/AuthService` and `Auth/CharacterService` (identity and character
  application services).
- `Migrations/*` (committed EF Core migrations).

The API project references `Infrastructure` but never sees Npgsql or EF Core
directly. `ServiceCollectionExtensions.AddRookPersistence(connectionString)`
is the only registration call the API uses for the database.

Domain types (`Account`, `AccountSession`, `Character`) live in
`ProjectRook.Domain` as plain POCOs. The same types are mapped to the
database in the Infrastructure project via Fluent API; no EF attributes are
on the domain types.

### 2. Transport and contract split

`AuthService` and `CharacterService` are exposed over **REST** because they
are not part of the game loop (PLAN §3.3):

- `POST /api/accounts/register` — email + password + displayName.
- `POST /api/accounts/login` — email + password.
- `POST /api/accounts/logout` — Authorization: Bearer …
- `GET  /api/characters` — list characters of the authenticated account.
- `POST /api/characters` — create a character.
- `GET  /api/characters/{id}` — get one character.
- `DELETE /api/characters/{id}` — delete a character.

All authenticated endpoints expect `Authorization: Bearer <token>`. The REST
DTOs are defined in `ProjectRook.Api/Contracts/RestContracts.cs` and never
expose EF-mapped entities (AGENTS.md §6).

The realtime channel (`/gamehub`) keeps its existing SignalR contract
but is now authenticated via the `access_token` query-string parameter
(SignalR's standard `accessTokenFactory`). The hub's `OnConnectedAsync`
validates the token against the database, attaches the account id to
`Context.Items`, and rejects the connection on failure. `EnterWorld` takes
a `characterId` string and loads the persistent character before creating a
`GuestSession`.

### 3. Token model

`AccountSession` is an opaque server-side token row:

- `token` (PK) — `sess-{Guid:N}` random string.
- `account_id` — FK to `accounts`.
- `created_at`, `expires_at` (UTC, timestamptz).
- `IsExpired(now)` — true once now >= expires_at.

Default lifetime is 7 days. The token is the only thing the client stores
(in `localStorage` under `project-rook.session`). There is no JWT, no
refresh token, and no separate API gateway — keeping the attack surface
small for an MVP. Tokens are checked on every hub connect and every REST
call.

### 4. Character model

`Character` is the persisted avatar:

- id (uuid), account_id (uuid), name (varchar 32, unique case-insensitive
  via `LOWER(name)` check), map_id, x, y, health, max_health, level,
  experience, equipment_json (jsonb), backpack_json (jsonb), created_at,
  last_saved_at.

`equipment_json` and `backpack_json` are JSON columns because the inventory
shape will change across phases (FASE 6 shops, FASE 7 quest items, FASE 8
skills, etc.). Normalising them into separate tables is a premature
optimisation for an MVP with 20 concurrent users.

The JSON shape is owned by `CharacterInventorySerializer` in
`ProjectRook.Game`. The serializer is the single source of truth for
capturing a `Game.Inventory` into a `CharacterInventorySnapshot` and for
restoring it. Both the API save path and the periodic save service use the
serializer, so the wire format and the in-memory format never drift.

New characters start with a `worn-backpack` already equipped and a
20-slot empty backpack. The service builds that snapshot via
`CharacterInventorySerializer.CreateStartingSnapshot(...)` and writes the
serialized JSON into the new row, so the next load round-trips identically.

### 5. Save strategy

We save in three places, never per tick:

- **On disconnect.** `GameHub.OnDisconnectedAsync` calls
  `PersistSessionAsync`, which writes the dirty `GuestSession` back to its
  `Character` and calls `SaveChangesAsync`.
- **Periodic dirty save.** `CharacterSaveService` is a `BackgroundService`
  that wakes every `Persistence:SaveIntervalSeconds` (default 30s). It
  pulls the dirty session set from `SessionStore.TakeDirtySessions()` and
  writes each one in its own `DbContext` scope. Failures are logged and the
  session stays dirty for the next tick.
- **On inventory/equipment state changes.** `SessionStore.MarkDirty` is
  called from `GameHub` after any mutation (move, attack, pickup, equip,
  split, use item) and from `GameLoopService` after creature damage or
  respawn-driven resets. The connection is just an in-memory key in
  `SessionStore`; the dirty bit is per-connection.

Saving is idempotent because we always load the latest `Character` row
before writing. Two writes that race will both read the same source row
and the second one wins, but the content is the same (last write wins is
acceptable for solo gameplay; multiplayer character sharing is out of scope
of the MVP).

### 6. Realtime auth and character binding

`GameHub.OnConnectedAsync`:

1. Read `access_token` from `Context.GetHttpContext().Request.Query`.
2. Call `IAuthService.ValidateTokenAsync(token)`.
3. If invalid, `Context.Abort()` and return.
4. Cache `accountId` in `Context.Items["AccountId"]`.

`GameHub.EnterWorld(characterId)`:

1. Resolve the cached `accountId` (revalidates if missing).
2. Parse the character id.
3. `ICharacterService.LoadAsync(accountId, characterId)` enforces ownership.
4. `SessionStore.IsCharacterActive(characterId)` enforces the "one active
   session per character" rule from PLAN §5.
5. `SessionStore.CreateForCharacter(character, connectionId)` builds a
   `GuestSession` from the loaded `Character` (via
   `GuestSession.FromCharacter`) and registers both directions of the
   index (`connection → character` and `character → connection`).

The `SessionStore` is the single owner of the in-memory session state, and
the dirty tracker lives next to it. `GuestSession` is no longer a "guest"
in the anonymous sense — it is a per-connection view of a persistent
character. The name `GuestSession` is kept to minimise diff churn, and it
is flagged for renaming in a later phase.

### 7. Tests

- **Unit tests** in `ProjectRook.UnitTests` cover `Pbkdf2PasswordHasher`,
  `AuthService` (with EF Core in-memory provider), `CharacterService`, and
  the inventory serializer round-trip.
- **Integration tests** in `ProjectRook.IntegrationTests` use Testcontainers
  to spin a real `postgres:16-alpine` container and run migrations against
  it. They are wrapped in `[SkippableFact]` so they are skipped, not failed,
  when Docker is unavailable.
- The existing `HealthEndpointTests` now uses a `NoDbFactory` that disables
  startup migrations so the health endpoint can be tested without a database.

## Consequences

- Account/character state survives server restarts and reconnects.
- Passwords are never stored in plain text; PBKDF2 with 100k iterations is
  far above the minimum recommended for new applications in 2026 and remains
  configurable in `Pbkdf2PasswordHasher` constants.
- The token in `localStorage` is the only secret on the client. There is no
  cookie, no JWT, and no refresh flow. If the user clears storage they have
  to log in again, which is acceptable for an MVP.
- Inventory state is two JSON columns today. If FASE 9 needs rich querying
  (e.g. "find all characters holding X"), we will need to revisit and
  normalise. The `EquipmentJson` / `BackpackJson` columns are easy to
  back-fill into new tables because the `CharacterInventorySerializer` is
  the single source of truth.
- A character can only be active in one SignalR connection at a time. The
  PLAN notes this is the initial rule; a future phase can relax it when
  party/raid play is designed.
- The GameLoop mutates session health and position; both call
  `MarkDirty`. The periodic save is independent of network state, so an
  unexpected disconnect still flushes on the next tick.
- `GuestSession` carries a `CharacterId` and `AccountId` even though
  "Guest" is now a misnomer. Renaming it is a small follow-up.

## Alternatives considered

1. **JWT with refresh tokens.** More moving parts (signing keys, refresh
   flow, revocation) and no current benefit. Opaque session tokens are
   simpler, can be revoked immediately, and do not require an external
   identity provider. PLAN explicitly says no JWT/refresh dance at this
   phase.

2. **Normalised inventory tables** (one row per slot, FKs to a shared
   `items` table). Cleaner for querying but adds four tables and many
   rows for an MVP with 20 players. We already serialise/deserialise in
   `CharacterInventorySerializer`, so the cost of normalising later is
   bounded and well-defined.

3. **Saving the entire `GuestSession` as a single JSON blob** instead of
   splitting equipment vs. backpack. Rejected because we want to keep the
   snapshot format compatible with `WriteTo`/`FromCharacter` and the
   existing inventory tests assert specific slot indexes.

4. **Per-connection scoped `DbContext`.** SignalR hubs are short-lived and
   `DbContext` is not thread-safe. We register `RookDbContext` as scoped
   and use `IServiceScopeFactory` in the periodic save service to write
   each dirty session in its own scope.

5. **Auto-save on every state change** instead of dirty-tracking. The
   PLAN rule is "no per-tick database access" and a player moving rapidly
   could trigger many writes per second. Dirty tracking + periodic save
   keeps the database I/O predictable and below the simulation tick rate.
