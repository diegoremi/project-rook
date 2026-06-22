# ADR 0001 — Realtime transport: SignalR with automatic reconnect

## Status

Accepted — 2026-06-17

## Context

FASE 0 (Walking Skeleton) needs a realtime channel between the browser client and the
authoritative game server so the client can show connection status
(`Connecting`, `Connected`, `Disconnected`). The PRD and PLAN mandate:

- Server authority (PRD §5.3, AGENTS.md §5.1) — the client must never own canonical state.
- A tile-based 2D MMORPG that will later need low-latency push of movement, combat and
  spawn events to many clients.
- A browser-only client (PRD §1, "Plataforma inicial: Navegador de escritorio").
- A modular monolith on .NET 10 / ASP.NET Core (PLAN.md §2, AGENTS.md §4).
- No microservices or extra infrastructure beyond what the current phase requires
  (AGENTS.md §4).

The PLAN already fixes SignalR as the realtime transport for the stack, so the decision
here is not *whether* to use SignalR, but *how* to wire it for FASE 0 and which reconnect
behaviour to adopt so later phases inherit a stable contract.

## Decision

1. Use **ASP.NET Core SignalR** as the only realtime transport for the MVP.
2. Expose a single hub `GameHub` mapped at `/gamehub`. It is an empty `Hub` in FASE 0
   (connection lifecycle only); domain methods are added in later phases.
3. The client connects with **`withAutomaticReconnect()`** so transient drops surface as
   a `Reconnecting` state instead of a hard disconnect.
4. Map four explicit client-visible connection states derived from SignalR lifecycle:
   - `Connecting` — before the initial connection resolves.
   - `Connected` — `HubConnection.onconnected`.
   - `Reconnecting` — `HubConnection.onreconnecting`.
   - `Disconnected` — `HubConnection.onclose` without an active reconnect.
5. Keep the status→label mapping in a pure, framework-free module
   (`client/src/ui/connection-status.ts`) so it is unit-testable without a DOM or Phaser.
6. Health is exposed separately via a plain HTTP `GET /health` endpoint
   (ASP.NET Core health checks), independent of SignalR, so orchestration and smoke tests
   do not require a WebSocket handshake.
7. The game domain must not depend on SignalR (AGENTS.md §5.2). `GameHub` is an adapter;
   when domain commands appear, the hub will translate messages into application commands
   and never expose persistence entities over the wire.

## Consequences

- The client gets a single, stable realtime endpoint for the whole MVP; later phases add
  methods to `GameHub` instead of introducing a second transport.
- Auto-reconnect means the UI must handle a `Reconnecting` state gracefully; by FASE 1 the
  client must not treat a reconnect as a fresh session unless the server says so.
- Health checks and realtime stay decoupled: `/health` can be used by Docker/orchestration
  in FASE 10 without spinning up a hub client.
- No extra infrastructure (Redis backplane, message broker) is introduced in FASE 0.
  A backplane is only justified when multiple server instances exist, which the MVP does
  not require (AGENTS.md §4, PRD §27).

## Alternatives considered

- **Raw WebSockets.** More control, but we would reimplement framing, reconnect, and
  client lifecycle that SignalR already provides, with no current requirement that
  SignalR cannot meet.
- **REST polling.** Rejected: PRD requires realtime push of movement/combat events and
  explicit rules against per-tick broadcast patterns that polling would encourage.
- **Client-side reconnect disabled.** Rejected: a hard disconnect on every transient
  network blip would make the FASE 0 manual test ("stop server → Disconnected") and
  later reconnection flows harder to reason about. Auto-reconnect gives a distinct
  `Reconnecting` state we can unit-test.
