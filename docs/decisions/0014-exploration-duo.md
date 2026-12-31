# ADR 0014 · Invite-only online exploration

Accepted for the two-player external test in phase 10.

## Context

The exploration scene already runs two players through one TypeScript simulation in
a SharedWorker. A second computer cannot connect to that worker. The private demo's
single inventory belongs to its owner. The .NET server runs a different world.

## Decision

Build the exploration client and a Cloudflare Worker from the same Tiled maps and
combat rules. Each online room runs one DuoWorld in a SQLite-backed Durable Object.
The Worker serves the client assets and routes same-origin WebSocket upgrades at
`/api/rooms/<uuid>`. The public lobby can create separate rooms. There is no room list.

- The browser creates independent random UUIDs for the room, its own seat and
  the single guest invitation. Only the room ID is sent in the request path.
  Invitations travel in URL fragments. The server admits the first guest who
  presents the invitation with their own new key, then removes the invitation.
  Access keys stay in the browser's local storage and the room's persistent state.
  A second connection with the same key replaces the previous one.
- Version 1 messages are defined in `client/src/explore/room-protocol.ts`.
  After a join and welcome, players send commands and revisioned inventory actions.
  The server derives movement, stats, combat, drops and respawns. It sends a view
  for each player at most every 50 ms, suppressing duplicate idle frames.
  Server pings maintain liveness. Each socket has a message and size limit.
- A synchronous write persists seat ownership, class choices, both inventories,
  ground piles, corpses and respawn deadlines when they change. Each player sees
  their own equipment, four packs and stash together with the shared floor.
  Competing transfers at the same revision commit once. Clients refresh on a
  conflict and never automatically repeat a transfer after losing its reply.
- Disconnecting stops movement and leaves the character in the world for 15 seconds.
  A quick reconnect can retain its combat state. After that grace period the seat
  remains reserved and the character returns to town on re-entry. When the last
  character leaves, the simulation stops. An eviction or new deployment also
  resets transient positions, health and unfinished fights.

## Consequences

The game has no account or recovery flow. Clearing site data or using a different
browser loses access to the seat. Only share a fresh invitation with the intended
guest. Items deliberately placed on the ground can be picked up by either player.
Rooms retain their saves. Monitor storage, duration and request quotas before
inviting a larger audience. This initial test has no global account or creation cap.
The regular exploration build and the .NET client keep their existing saves.

## Alternatives considered

The existing SignalR service would require porting the exploration rules to C#.
Peer hosting would interrupt the guest's session when the host leaves.
