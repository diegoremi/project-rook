import { describe, expect, it, onTestFinished, vi } from 'vitest';
import html from '../index.html?raw';
import { Motion } from '../src/explore/motion';
import { Spellbar } from '../src/explore/spellbar';
import { Training } from '../src/explore/training';

const lairs = [
  { x: 10, y: 16 },
  { x: 37, y: 16 },
];
const adjacent = { x: 11, y: 16 };
const empty = { attack: 0, defense: 0, speed: 0 };
const cave = (roll = 0.5) => new Training(lairs, 'cave', undefined, undefined, () => roll);

describe('Equipment in combat', () => {
  it('keeps bonuses on the owner through character changes and stair trips', () => {
    const town = new Training(lairs);
    const sword = { attack: 8, defense: 4, speed: 25 };
    town.setGear(sword);
    const battle = cave();
    battle.resumeFrom(town);
    expect(battle.gear).toEqual(sword);
    battle.select(2);
    expect(battle.gear).toEqual(empty);
    battle.setGear({ ...empty, attack: 7 });
    town.resumeFrom(battle);
    expect(town.gear.attack).toBe(7);
    town.select(0);
    expect(town.gear).toEqual(sword);
    town.setGear(empty);
    expect(town.gear).toEqual(empty);
  });

  it('locks the weapon at launch and adds its power before weakness and critical multipliers', () => {
    const battle = cave(0);
    battle.select(2);
    battle.setGear({ ...empty, attack: 7 });
    expect(battle.cast(2, adjacent, 0)).toBeNull();
    battle.setGear(empty);
    expect(battle.cast(0, adjacent, 0)).toBeNull();
    battle.update(265, adjacent);
    expect(battle.drain().filter((event) => event.type === 'hit')).toMatchObject([
      { id: 'ice', critical: true, amount: 126 },
      { id: 'arcane', critical: true, amount: 44 },
    ]);
  });

  it('uses current defense before ward and never reduces unshielded damage below one', () => {
    const battle = cave();
    const east = { x: 34, y: 16 };
    battle.select(1);
    expect(battle.cast(2, east, -1)).toBeNull();
    battle.update(100, east);
    battle.setGear({ ...empty, defense: 10 });
    battle.update(battle.breaths[0].remaining, east);
    expect(battle.hero.hp).toBe(battle.hero.maxHp);
    expect(battle.hero.absorb).toBe(4);
    battle.select(0);
    battle.setGear({ ...empty, defense: 10 });
    battle.update(600, east);
    expect(battle.hero.hp).toBe(battle.hero.maxHp - 1);
  });

  it('updates attack previews on weapon changes without losing keyboard focus or remaining cooldown', () => {
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
    onTestFinished(() => document.body.replaceChildren());
    const battle = cave();
    battle.select(2);
    const cast = vi.fn();
    const bar = new Spellbar(battle, cast);
    const ice = () => document.querySelectorAll<HTMLButtonElement>('#spells button')[2];
    expect(ice().getAttribute('aria-description')).toContain('70 de daño');
    ice().focus();
    expect(battle.cast(2, adjacent, 0)).toBeNull();
    battle.setGear({ ...empty, attack: 7 });
    bar.update(0);
    expect(ice().getAttribute('aria-description')).toContain('84 de daño\nCrítico de 126 (30 %)');
    expect(document.activeElement).toBe(ice());
    expect(ice().querySelector('.recharge')?.textContent).toBe('4');
    battle.setGear(empty);
    bar.update(0);
    expect(ice().getAttribute('aria-description')).toContain('70 de daño');
    ice().click();
    expect(cast).toHaveBeenCalledWith(2);
  });
});

describe('Boot speed', () => {
  it.each([
    [1, 0, 160],
    [-1, -1, 240],
  ])('speeds up a tap in direction %i, %i', (dx, dy, ms) => {
    const motion = new Motion(adjacent, () => true);
    motion.setSpeed(25);
    motion.steer(dx, dy);
    motion.steer(0, 0);
    motion.update(ms - 1);
    expect(motion.tile).toEqual(adjacent);
    motion.update(1);
    expect(motion.tile).toEqual({ x: adjacent.x + dx, y: adjacent.y + dy });
  });

  it('changes the remaining travel time mid-route without moving the interpolated position', () => {
    const motion = new Motion(adjacent, () => true);
    expect(motion.goTo(13, 16)).toBe(true);
    motion.update(100);
    motion.setSpeed(25);
    expect(motion.position.x).toBe(11.5);
    motion.update(160);
    motion.setSpeed(0);
    expect(motion.position.x).toBe(12.5);
    motion.update(99);
    expect(motion.moving).toBe(true);
    motion.update(1);
    expect(motion.tile.x).toBe(13);
    expect(motion.target).toBeNull();
  });
});
