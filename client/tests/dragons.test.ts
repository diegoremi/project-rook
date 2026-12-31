import { describe, expect, it } from 'vitest';
import { Encounter } from '../src/explore/encounter';
import { Motion } from '../src/explore/motion';
import { FREEZE_MS, Training } from '../src/explore/training';

const lairs = [
  { x: 10, y: 16 },
  { x: 37, y: 16 },
];
const west = { x: 13, y: 16 };
const center = { x: 23, y: 16 };
const east = { x: 34, y: 16 };
const cave = () => new Training(lairs, 'cave', undefined, undefined, () => 0.5);

describe('Dragon attacks', () => {
  it('only alerts the nearby dragon, locks its cone early and allows a sidestep', () => {
    const game = cave();
    expect(game.targets.map((t) => t.hp)).toEqual([260, 440]);
    game.update(500, center);
    expect(game.breaths).toEqual([]);
    expect(game.drainDragonEvents()).toEqual([]);

    const edge = { x: 17, y: 16 };
    game.update(100, edge);
    expect(game.breaths).toHaveLength(1);
    const warning = game.breaths[0];
    expect(warning.source).toBe(0);
    expect(warning.duration).toBeGreaterThanOrEqual(800);
    expect(warning.remaining).toBe(warning.duration - 50);
    expect(warning.tiles).toContainEqual(edge);
    expect(warning.tiles.every((t) => t.x > 10 && t.x <= 17)).toBe(true);
    game.update(warning.remaining, { x: 13, y: 19 });
    expect(game.drainDragonEvents()).toEqual([{ type: 'breath', source: 0, tiles: warning.tiles }]);
    expect(game.hero.hp).toBe(game.hero.maxHp);
    expect(game.fires).toEqual([]);
  });

  it('hits the aimed tile even on a diagonal and never sends a training counter', () => {
    const game = cave();
    const diagonal = { x: 9, y: 15 };
    expect(game.cast(0, diagonal, 0)).toBeNull();
    game.update(1500, diagonal);
    expect(game.drain().map((event) => event.type)).toEqual(['cast', 'hit']);
    expect(game.drainDragonEvents()).toMatchObject([
      { type: 'breath', source: 0, tiles: expect.arrayContaining([diagonal]) },
      { type: 'damage', source: 0, damage: 24, absorbed: 0 },
    ]);
    expect(game.hero.hp).toBe(game.hero.maxHp - 24);
  });

  it('burns Magno’s footprint on a timer and stops damaging a hero who steps off it', () => {
    const game = cave();
    game.update(100, east);
    const warning = game.breaths[0];
    game.update(warning.remaining, east);
    expect(game.fires.map((fire) => fire.tile)).toEqual(warning.tiles);
    expect(game.hero.hp).toBe(game.hero.maxHp - 38);
    const duration = game.fires[0].remaining;
    game.update(1200, east);
    expect(game.hero.hp).toBe(game.hero.maxHp - 38 - 16 - 23);
    expect(game.drainDragonEvents().map((e) => e.type)).toEqual([
      'breath',
      'damage',
      'burn',
      'damage',
      'melee',
      'damage',
      'burn',
      'damage',
    ]);
    game.update(duration - 1200, center);
    expect(game.fires).toEqual([]);
    expect(game.drainDragonEvents()).toEqual([]);
  });

  it('freezes an incoming breath at the time the ice projectile lands', () => {
    const game = cave();
    game.select(2);
    expect(game.cast(2, west, 0)).toBeNull();
    game.update(100, west);
    game.update(game.breaths[0].remaining, west);
    expect(game.breaths[0].remaining).toBe(FREEZE_MS);
    expect(game.drainDragonEvents()).toEqual([]);
    game.update(FREEZE_MS, west);
    expect(game.hero.hp).toBeLessThan(game.hero.maxHp);
  });

  it('absorbs fire with ward, then redirects burning damage into mana', () => {
    const game = cave();
    game.select(1);
    expect(game.cast(2, east, -1)).toBeNull();
    game.update(1200, east);
    expect(game.hero.shield).toBeNull();
    expect(game.hero.hp).toBe(game.hero.maxHp - 6);
    game.select(2);
    expect(game.cast(3, east, -1)).toBeNull();
    const mana = game.hero.mp;
    game.update(600, east);
    expect(game.hero.hp).toBe(game.hero.maxHp);
    expect(game.hero.mp).toBe(mana - 8);
    expect(game.drainDragonEvents().filter((e) => e.type === 'damage')).toEqual([
      { type: 'damage', source: 1, absorbed: 32, damage: 6 },
      { type: 'damage', source: 1, absorbed: 8, damage: 0 },
    ]);
  });

  it('immediately replenishes health on a lethal hit without stopping subsequent attacks', () => {
    const game = cave();
    game.hero.hp = 2;
    game.update(950, west);
    expect(game.hero.hp).toBe(game.hero.maxHp);
    game.update(3200, west);
    expect(game.hero.hp).toBe(game.hero.maxHp - 24 - 14);
  });

  it('resolves attacks and burning identically with coarse and fine updates', () => {
    function play(step: number) {
      const game = cave();
      for (let i = 0; i < 15000; i += step) game.update(step, east);
      return [game.hero, game.fires, game.breaths, game.drainDragonEvents()];
    }
    expect(play(15000)).toEqual(play(50));
  });
});

describe('Cave progression', () => {
  it.each([0, 1, 2, 3])('can defeat Magno with class %i from full health', (hero) => {
    const game = cave();
    const adjacent = { x: 36, y: 16 };
    game.select(hero);
    for (let i = 0; i < 20 && game.targets[1].hp; i++) {
      expect(game.cast(0, adjacent, 1)).toBeNull();
      game.update(game.skills[0].cooldown, adjacent);
      expect(game.hero.hp).toBeGreaterThan(0);
    }
    expect(game.targets[1].hp).toBe(0);
    expect(game.drainDragonEvents().filter((e) => e.type === 'defeat')).toEqual([
      { type: 'defeat', source: 1, tile: lairs[1] },
    ]);
  });

  it('selects the nearest living dragon, respects explicit targets and skips restored corpses', () => {
    const motion = new Motion(east, () => true);
    const encounter = new Encounter(motion, lairs, 'cave');
    encounter.select(3);
    expect(encounter.request(0, 0)).toBeNull();
    expect(motion.target).not.toBeNull();
    expect(encounter.request(0)).toBeNull();
    expect(encounter.target).toBe(1);
    expect(motion.target).toBeNull();
    encounter.update(700);
    expect(encounter.battle.targets[1].hp).toBeLessThan(440);
    encounter.battle.restoreRespawn(1, 30000);
    expect(encounter.request(0, 1)).toMatch(/caído/);
    expect(encounter.request(0)).toBeNull();
    expect(encounter.target).toBe(0);
    encounter.cancel();
    encounter.battle.restoreRespawn(0, 20000);
    expect(encounter.request(0)).toMatch(/No hay/);
    encounter.update(19000);
    expect(encounter.battle.drainDragonEvents()).toEqual([]);
  });

  it('waits for the full automatic respawn time and discards overkill projectiles', () => {
    const game = cave();
    game.targets[1].hp = 1;
    game.select(2);
    game.cast(0, east, 1);
    game.cast(1, east, 1);
    game.update(2000, east);
    expect(game.targets[1].hp).toBe(0);
    expect(game.breaths).toEqual([]);
    expect(game.drainDragonEvents()).toEqual([{ type: 'defeat', source: 1, tile: lairs[1] }]);
    expect(game.drain().some((e) => e.type === 'revive')).toBe(false);
    expect(game.targets[1].respawnMs).toBe(30000 - 2000 + 355);
    game.update(game.targets[1].respawnMs - 1, east);
    expect(game.targets[1].hp).toBe(0);
    game.update(1, east);
    expect(game.drainDragonEvents()).toEqual([{ type: 'respawn', source: 1 }]);
    expect(game.targets[1].hp).toBe(440);
    game.update(50, east);
    expect(game.breaths[0].source).toBe(1);
  });

  it('shares heroes across floors, clears old fire and counts down an inactive lair', () => {
    const surface = new Training(lairs);
    surface.select(1);
    surface.cast(2, west, -1);
    surface.cast(0, west, 0);
    surface.update(400, west);
    const underground = new Encounter(new Motion(east, () => true), lairs, 'cave', surface).battle;
    expect(underground.selected).toBe(1);
    expect(underground.hero.shieldMs).toBe(6600);
    expect(underground.remaining(0)).toBe(350);
    underground.restoreRespawn(0, 20000);
    expect(underground.cast(0, east, 1)).toMatch(/recargando/);
    underground.update(1200, east);
    const { hp, mp } = underground.hero;
    const fire = underground.fires;
    expect(fire.length).toBeGreaterThan(0);
    surface.resumeFrom(underground);
    expect(surface.hero).toMatchObject({ hp, mp });
    surface.update(2000, west);
    expect(surface.drain()).toEqual([]);
    expect(surface.remaining(2)).toBe(4900);
    expect(surface.fires).toEqual([]);
    surface.select(0);
    underground.resumeFrom(surface);
    expect(underground.selected).toBe(0);
    expect(underground.targets[0].hp).toBe(0);
    expect(underground.fires).toEqual([]);
    expect(underground.targets[0].respawnMs).toEqual(16800);
    underground.update(600, east);
    expect(underground.hero.hp).toBe(underground.hero.maxHp);
  });
});

describe('Hunting, melee and automatic respawns', () => {
  it('patrols both lairs, never attacks the landing and stays inside the home territory', () => {
    const b = cave();
    const paths = [new Set<string>(), new Set<string>()];
    for (let i = 0; i < 300; i++) {
      b.update(100, center);
      b.targets.forEach(({ tile }, index) => {
        expect(b.dragonMode(index)).toBe('patrol');
        paths[index].add(tile.x + ',' + tile.y);
        expect(Math.abs(tile.x - lairs[index].x)).toBeLessThanOrEqual(3);
        expect(Math.abs(tile.y - lairs[index].y)).toBeLessThanOrEqual(3);
      });
    }
    expect(paths.every((p) => p.size > 7)).toBe(true);
    expect(b.drainDragonEvents()).toEqual([]);
  });

  it('requires clear sight before aggro and cannot see diagonally through a wall', () => {
    const b = new Training(lairs, 'cave', undefined, (x, y) => x !== 11 || y === 22);
    expect(b.hasSight(lairs[0], { x: 11, y: 17 })).toBe(false);
    expect(b.hasSight(lairs[0], { x: 12, y: 16 })).toBe(false);
    b.update(2000, west);
    expect(b.dragonMode(0)).toBe('patrol');
    expect(b.breaths).toHaveLength(0);
    expect(b.drainDragonEvents()).toEqual([]);
  });

  it.each([0, 1])(
    'dragon %i closes the gap, swipes only adjacent to a hero and returns home',
    (i) => {
      const b = cave();
      const hero = { x: lairs[i].x + (i ? -6 : 6), y: 16 };
      const changes = new Set<number>();
      let claws = 0;
      for (let frame = 0; frame < 150; frame++) {
        const before = b.hero.hp;
        b.update(50, hero);
        const tile = b.targets[i].tile;
        changes.add(tile.x);
        expect(tile).not.toEqual(hero);
        const events = b.drainDragonEvents();
        const strike = events.findIndex((e) => e.type === 'melee');
        if (strike >= 0) {
          claws++;
          expect(Math.max(Math.abs(tile.x - hero.x), Math.abs(tile.y - hero.y))).toBe(1);
          // A burning tile can tick just before Magno swipes in the same frame.
          let hp = before;
          for (const event of events.slice(0, strike)) {
            if (event.type === 'damage') hp = hp - event.damage || b.hero.maxHp;
          }
          const claw = i ? 23 : 14;
          expect(events[strike + 1]).toMatchObject({
            type: 'damage',
            source: i,
            damage: Math.min(hp, claw),
          });
          expect(b.hero.hp).toBe(hp <= claw ? b.hero.maxHp : hp - claw);
        }
      }
      expect(changes.size).toBeGreaterThanOrEqual(6);
      expect(claws).toBeGreaterThan(0);
      b.update(100, center);
      expect(b.dragonMode(i)).toBe('return');
      b.update(5000, center);
      expect(b.dragonMode(i)).toBe('patrol');
      expect(
        b.drainDragonEvents().filter((e) => e.type === 'damage' || e.type === 'melee'),
      ).toEqual([]);
    },
  );

  it('keeps the hero’s in-progress step free even when a dragon respawns on the landing spot', () => {
    const b = cave();
    b.restoreRespawn(0, 100);
    const step = { x: 9, y: 15 };
    b.update(100, lairs[0], step);
    expect(b.targets[0].tile).not.toEqual(lairs[0]);
    expect(b.targets[0].tile).not.toEqual(step);
    expect(b.targets[0].hp).toBe(260);
    expect(b.drainDragonEvents()).toEqual([{ type: 'respawn', source: 0 }]);
  });

  it('freezes approaching dragons along with their claws and next breath', () => {
    const b = cave();
    b.select(2);
    b.update(950, west);
    b.cast(2, west, 0);
    b.update(400, west);
    expect(b.dragonFrozen(0)).toBe(true);
    expect(b.dragonFrozen(1)).toBe(false);
    const pos = b.targets[0].tile;
    b.drainDragonEvents();
    b.update(1900, west);
    expect(b.targets[0].tile).toEqual(pos);
    expect(b.drainDragonEvents()).toEqual([]);
    b.update(1500, west);
    expect(b.dragonFrozen(0)).toBe(false);
    expect(b.targets[0].tile).not.toEqual(pos);
    expect(b.drainDragonEvents().some((e) => e.type === 'melee')).toBe(true);
  });
});
