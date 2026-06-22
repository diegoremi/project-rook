import { describe, expect, it } from 'vitest';
import { TILE_SIZE } from '../src/game/config/geometry';
import { GameConfig } from '../src/game/config/GameConfig';
import { COLLIDING_TILES, WorldTileIds } from '../src/game/maps/WorldTileIds';
import { GROUND_MAP, WORLD_WIDTH, WORLD_HEIGHT, PLAYER_SPAWN, SLIME_SPAWN, COIN_SPAWN } from '../src/game/maps/WorldMap';
import { GeometricPalette } from '../src/game/rendering/geometric-palette';

describe('geometry configuration', () => {
  it('uses a 16 px logical tile for the standalone slice', () => {
    expect(TILE_SIZE).toBe(16);
  });

  it('declares the expected player and creature stats', () => {
    expect(GameConfig.player.maxHealth).toBeGreaterThan(0);
    expect(GameConfig.player.attack).toBeGreaterThan(0);
    expect(GameConfig.monster.slime.maxHealth).toBeGreaterThan(0);
    expect(GameConfig.monster.slime.xpReward).toBeGreaterThan(0);
  });

  it('uses a readable, fixed entity palette', () => {
    expect(GeometricPalette.player).not.toBe(GeometricPalette.npc);
    expect(GeometricPalette.npc).not.toBe(GeometricPalette.creature);
    expect(GeometricPalette.creature).not.toBe(GeometricPalette.item);
  });
});

describe('WorldTileIds', () => {
  it('marks trees, bushes and water as colliding semantic tiles', () => {
    expect(COLLIDING_TILES.has(WorldTileIds.treeTop)).toBe(true);
    expect(COLLIDING_TILES.has(WorldTileIds.bush)).toBe(true);
    expect(COLLIDING_TILES.has(WorldTileIds.water)).toBe(true);
  });

  it('does not mark walkable tiles as colliding', () => {
    expect(COLLIDING_TILES.has(WorldTileIds.grass)).toBe(false);
    expect(COLLIDING_TILES.has(WorldTileIds.path)).toBe(false);
  });
});

describe('WorldMap', () => {
  it('is a 20x20 grid', () => {
    expect(WORLD_WIDTH).toBe(20);
    expect(WORLD_HEIGHT).toBe(20);
    expect(GROUND_MAP.length).toBe(WORLD_HEIGHT);
    for (const row of GROUND_MAP) {
      expect(row.length).toBe(WORLD_WIDTH);
    }
  });

  it('only references named tile kinds', () => {
    const validTiles = new Set(Object.values(WorldTileIds));
    for (const row of GROUND_MAP) {
      for (const tile of row) {
        expect(validTiles.has(tile)).toBe(true);
      }
    }
  });

  it('places the player, slime and coin on walkable tiles', () => {
    const groundAt = (pos: { tileX: number; tileY: number }) => GROUND_MAP[pos.tileY]![pos.tileX]!;
    for (const pos of [PLAYER_SPAWN, SLIME_SPAWN, COIN_SPAWN]) {
      expect(COLLIDING_TILES.has(groundAt(pos))).toBe(false);
    }
  });

  it('places spawns at distinct tiles', () => {
    const all = [PLAYER_SPAWN, SLIME_SPAWN, COIN_SPAWN];
    expect(new Set(all.map((p) => `${p.tileX},${p.tileY}`)).size).toBe(all.length);
  });
});
