import { describe, expect, it } from 'vitest';
import { Training, kits } from '../src/explore/training';

const from = { x: 5, y: 5 };
const far = { x: 20, y: 10 };
function practice(index = 0) {
  const game = new Training(
    [
      { x: 6, y: 5 },
      { x: 6, y: 6 },
      { x: 7, y: 5 },
    ],
    'surface',
    undefined,
    undefined,
    () => 0.5,
  );
  game.select(index);
  return game;
}

describe('Local training', () => {
  it('provides the correct skills in slot order', () => {
    expect(kits.map((kit) => kit.map((s) => s.id))).toEqual([
      ['slash', 'mend', 'whirl'],
      ['light', 'heal', 'ward'],
      ['arcane', 'fire', 'ice', 'mana'],
      ['arrow', 'rain'],
    ]);
  });

  it.each([
    [0, 0, 'slash', 1, 110],
    [1, 0, 'light', 5, 445],
    [2, 0, 'arcane', 6, 490],
    [2, 1, 'fire', 5, 445],
    [2, 2, 'ice', 5, 445],
    [3, 0, 'arrow', 6, 490],
  ] as const)('class %i slot %i applies %s once at impact', (hero, slot, id, range, delay) => {
    const game = practice(hero);
    const aim = { x: 6 - range, y: 5 - range };
    expect(game.cast(slot, { x: aim.x - 1, y: aim.y }, 0)).toMatch(/alcance/);
    expect(game.cast(slot, aim, 0)).toBeNull();
    expect(game.remaining(slot)).toBe(game.skills[slot].cooldown);
    expect(game.hero.mp).toBe(game.hero.maxMp - game.skills[slot].cost);
    expect(game.cast(slot, aim, 0)).toMatch(/recargando/);
    expect(game.drain()).toEqual([{ type: 'cast', id, target: 0, delay }]);
    game.update(delay - 1, aim);
    const victim = game.targets[0];
    expect(victim.hp).toBe(victim.maxHp);
    game.update(1, aim);
    expect(victim.hp).toBeLessThan(victim.maxHp);
    expect(game.drain()).toEqual([
      {
        type: 'hit',
        id,
        target: 0,
        amount: victim.maxHp - victim.hp,
        affinity: 'neutral',
        critical: false,
      },
    ]);
    game.update(5000, aim);
    expect(game.drain().filter((e) => e.type === 'hit')).toHaveLength(0);
    expect(game.remaining(slot)).toBe(0);
  });

  it('centers whirl on the hero and rain on the target, including diagonals', () => {
    const game = practice();
    expect(game.cast(2, far, -1)).toMatch(/cercanos/);
    expect(game.cast(2, from, 0)).toBeNull();
    expect(game.drain()).toEqual([{ type: 'cast', id: 'whirl', target: -1, delay: 110 }]);
    game.update(110, from);
    expect(game.drain().map((e) => 'target' in e && e.target)).toEqual([0, 1]);
    game.select(3);
    expect(game.cast(1, from, 0)).toBeNull();
    expect(game.drain()).toEqual([{ type: 'cast', id: 'rain', target: 0, delay: 650 }]);
    game.update(650, from);
    expect(game.drain().map((e) => 'target' in e && e.target)).toEqual([0, 1, 2]);
  });

  it('refuses invalid casts without spending mana or cooldown', () => {
    const game = practice(2);
    expect(game.cast(9, from, 0)).toBeTruthy();
    expect(game.cast(1, from, -1)).toBeTruthy();
    game.hero.mp = 1;
    expect(game.cast(1, from, 0)).toMatch(/maná/);
    expect(game.hero.mp).toBe(1);
    expect(game.remaining(1)).toBe(0);
    expect(game.drain()).toEqual([]);
  });

  it.each([0, 1])('caps self healing and rejects a wasted heal for class %i', (index) => {
    const game = practice(index);
    expect(game.cast(1, from, -1)).toMatch(/vida/);
    game.hero.hp -= 10;
    expect(game.cast(1, from, -1)).toBeNull();
    expect(game.hero.hp).toBe(game.hero.maxHp);
    expect(game.drain()).toEqual([
      { type: 'cast', id: index ? 'heal' : 'mend', target: -1, delay: 0 },
      { type: 'heal', amount: 10 },
    ]);
  });

  it('resolves an attack before suppressing duplicate lethal hits and respawns once', () => {
    const game = practice(2);
    const main = game.targets[0];
    main.hp = 5;
    game.cast(0, from, 0);
    game.cast(1, from, 0);
    game.drain();
    game.update(265, from);
    expect(game.drain()).toEqual([
      { type: 'hit', id: 'arcane', amount: 5, target: 0, affinity: 'neutral', critical: false },
    ]);
    expect(main.hp).toBe(0);
    game.update(main.respawnMs - 1, from);
    expect(game.cast(0, from, 0)).toBeTruthy();
    expect(game.drain()).toEqual([]);
    game.update(1, from);
    expect(main.hp).toBe(main.maxHp);
    expect(main.respawnMs).toBe(0);
    game.update(5000, from);
    expect(game.drain()).toEqual([{ type: 'revive', target: 0 }]);
  });

  it('preserves cooldowns, shield duration and resources while canceling old shots and replies', () => {
    const game = practice(1);
    game.cast(2, from, -1);
    game.cast(0, from, 0);
    game.update(300, from);
    game.drain();
    game.select(2);
    game.cast(1, from, 1);
    game.drain();
    game.select(3);
    game.update(1300, from);
    expect(game.drain()).toEqual([]);
    expect(game.hero.hp).toBe(game.hero.maxHp);
    expect(game.targets[1].hp).toBe(game.targets[1].maxHp);
    game.select(1);
    expect(game.hero.shieldMs).toBe(5400);
    expect(game.hero.mp).toBe(game.hero.maxMp - 20);
    expect(game.remaining(2)).toBe(6900);
    game.update(5400, from);
    expect(game.hero.shield).toBeNull();
    expect(game.hero.absorb).toBe(0);
  });

  it('absorbs only the remaining ward pool when the shield breaks', () => {
    const game = practice(1);
    game.cast(2, from, -1);
    for (let i = 0; i < 3; i++) {
      game.cast(0, from, 0);
      game.update(1100, from);
    }
    expect(game.hero.hp).toBe(game.hero.maxHp - 10);
    expect(game.hero.shield).toBeNull();
    const counters = game.drain().filter((e) => e.type === 'counter');
    expect(counters.map((c) => c.absorbed)).toEqual([14, 14, 4]);
  });

  it('redirects damage to available mana and never drops below one HP', () => {
    const game = practice(2);
    game.hero.hp = 3;
    game.hero.mp = 20;
    game.cast(3, from, -1);
    game.cast(0, from, 0);
    game.update(1015, from);
    expect(game.hero.mp).toBe(0);
    expect(game.hero.hp).toBe(1);
    expect(game.hero.shield).toBeNull();
    expect(game.drain().at(-1)).toEqual({ type: 'counter', absorbed: 7, damage: 2, target: 0 });
    game.update(120000, from);
    expect(game.hero.hp).toBe(game.hero.maxHp);
    expect(game.hero.mp).toBe(game.hero.maxMp);
  });

  it('delays the active reply with ice and never starts an automatic attack loop', () => {
    const game = practice(2);
    game.cast(0, from, 0);
    game.update(300, from);
    game.cast(2, from, 0);
    game.update(3014, from);
    expect(game.hero.hp).toBe(game.hero.maxHp);
    game.update(1, from);
    expect(game.hero.hp).toBeLessThan(game.hero.maxHp);
    game.drain();
    game.update(60000, from);
    expect(game.drain()).toEqual([]);
  });

  it('suppresses passive and out-of-range replies', () => {
    const game = practice();
    game.cast(0, from, 1);
    game.update(2000, from);
    game.cast(0, from, 0);
    game.update(2000, far);
    expect(game.drain().filter((e) => e.type === 'counter')).toEqual([]);
  });

  it('gives the same state and events with coarse or fine simulation steps', () => {
    const run = (step: number) => {
      const game = practice(3);
      game.targets[1].hp = 10;
      game.cast(1, from, 0);
      game.cast(0, from, 0);
      for (let t = 0; t < 5000; t += step) game.update(step, from);
      return [game.targets, game.hero, game.drain()];
    };
    expect(run(5000)).toEqual(run(10));
  });
});
