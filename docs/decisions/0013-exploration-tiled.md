# ADR 0013 · Tiled as the source of the exploration world

Accepted for the offline exploration client.

## Context

The first playable scene paired a single painted landscape with a manually maintained
collision mask. Relocating a building required editing both. The multiplayer world
has a separate content format and authoritative server simulation.

## Decision

Keep the exploration level as an orthogonal Tiled map with external atlas tilesets.
Store the TMJ, TSJs and original PNG artwork together under `client/src/explore/world`.
The developer can edit that folder with Tiled. Neither Tiled nor an export script
is required to play the game or build the client.

- `havenreach.ts` imports the editor files through Vite. `tiled.ts` resolves each
  external reference using the map's first GID, then exposes the embedded definitions
  to Phaser and builds a collision grid for the existing movement system.
- The first visible tile layer opens painted ground. Later terrain tiles may set
  `blocked` explicitly. Empty cells leave the previous layer unchanged. The center of
  a walkable tile represents the player's feet.
- A tile object uses a bottom-left anchor. Its collision rectangles use local
  top-left coordinates. The loader applies scale, layer position and horizontal or
  vertical mirroring. Passage rectangles open crossings, then solid rectangles
  take priority. Hidden objects and layers have no effect.
- `landscape.ts` renders terrain with Phaser tile layers. It draws each tile object
  separately, ordered by its base Y plus its scaled `depthOffset`. A foreground
  tree or roof fades while the player is behind it.
- Each map has one visible `Spawn` point on open ground. Map dimensions set the
  collision grid, camera bounds and overlay size.

## Consequences

The client loads a finite map in memory and draws the visible region. Maps can be
resized in Tiled. This version supports one floor, CSV arrays and plain tile and
object layers. Avoid group layers, image layers, rotations and polygon collisions.
Use terrain brushes for the 32 px sets and tile objects for scenery. The multiplayer
content, protocol, server validation and saved state remain independent.

The [editing guide](../../README.md#edit-the-exploration-map-in-tiled) covers the
workflow. Tests exercise the actual map, bridge removal, resizing, collision
precedence and routes from spawn.
