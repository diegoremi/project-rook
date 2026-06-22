# ADR 0002 — Multiplayer synchronization model

## Context

FASE 2 requires two or more clients to see each other, synchronize movement, and exchange
local chat messages. The server is authoritative and must control which events each client
receives. We need a model for broadcasting player enter/move/leave and chat events.

## Decision

Use **per-event server-side filtering with a simple interest radius**.

- Each session has a position on the map.
- The server maintains an in-memory `SessionStore` of all active sessions.
- When a player enters, moves, or leaves, the server iterates all sessions and sends events
  only to those within the interest radius (Chebyshev distance: `max(|dx|, |dy|) <= radius`).
- When a player moves, the server checks if any other player crossed the interest boundary
  (was in range before, out of range now, or vice versa) and sends `PlayerEntered` or
  `PlayerLeft` accordingly.
- Chat messages are broadcast to all nearby players including the sender.
- No global broadcast is used. No client-side filtering. The server is the sole arbiter of
  who sees what.

## Consequences

- Each event requires an O(n) scan of all sessions, where n is the total number of
  connected players. This is acceptable for the MVP target of 20 concurrent players.
- No spatial partitioning data structure is needed yet. A grid or quad-tree can be
  introduced in a later phase if player counts grow.
- Players only see and interact with nearby players, keeping network traffic proportional
  to local density rather than total server population.
- Interest boundary transitions produce enter/leave events, so the client never needs to
  compute range itself.

## Alternatives considered

1. **Global broadcast** — send all events to all connections. Simpler but wasteful at
   scale and violates the "areas of interest" requirement in PRD §21 and PLAN.md FASE 2.

2. **Client-side filtering** — send all events and let the client decide what to render.
   Violates server authority principles (AGENTS.md §5.1) and wastes bandwidth.

3. **Spatial hash grid** — partition the map into cells and only check sessions in nearby
   cells. More efficient at scale but premature for 20 players. Can be added later without
   changing the event contract.
