import { describe, expect, it } from 'vitest';
import { previewHit } from '../src/explore/affinities';
import { Encounter } from '../src/explore/encounter';
import { Expedition } from '../src/explore/expedition';
import { Motion } from '../src/explore/motion';
import { Training, type Floor } from '../src/explore/training';

const from = { x: 5, y: 5 };
const dummy = { x: 10, y: 5 };
const side = { x: 9, y: 5 };
const distant = { x: 1, y: 5 };

function priest(floor: Floor = 'surface') {
  const game = new Training([dummy, side], floor, undefined, undefined, () => 0.5);
  game.select(1);
  return game;
}

describe('Priest support for the simulated player', () => {
  it.each([15, 90])(
    'heals only the recipient missing %i HP and shares the self-heal cooldown',
    (missing) => {
      const game = priest();
      const ally = game.targets[0];
      ally.hp -= missing;
      const amount = Math.min(missing, 60);
      expect(game.cast(1, from, 0)).toBeNull();
      expect(ally.hp).toBe(ally.maxHp - missing + amount);
      expect(game.hero.mp).toBe(game.hero.maxMp - game.skills[1].cost);
      expect(game.remaining(1)).toBe(game.skills[1].cooldown);
      expect(game.drain()).toEqual([
        { type: 'cast', id: 'heal', target: 0, delay: 0 },
        { type: 'heal', amount, target: 0 },
      ]);
      game.hero.hp -= 8;
      expect(game.cast(1, from, -1)).toBeTruthy();
      expect(game.hero.hp).toBe(game.hero.maxHp - 8);
      game.update(1000, from);
      expect(game.drain()).toEqual([]);
    },
  );

  it('never redirects a wasted heal to the wounded caster', () => {
    const game = priest();
    game.hero.hp -= 20;
    expect(game.cast(1, from, 0)).toBeTruthy();
    expect(game.hero.hp).toBe(game.hero.maxHp - 20);
    expect(game.hero.mp).toBe(game.hero.maxMp);
    expect(game.remaining(1)).toBe(0);
    expect(game.cast(1, from, -1)).toBeNull();
    expect(game.hero.hp).toBe(game.hero.maxHp);
  });

  it.each([1, 2])(
    'rejects unsupported, dead, unknown and distant recipients for slot %i without payment',
    (slot) => {
      for (const floor of ['surface', 'cave'] as const) {
        const game = priest(floor);
        game.hero.hp -= 5;
        for (const recipient of game.targets) recipient.hp -= 20;
        const snapshot = { ...game.hero };
        for (const target of [1, 99]) expect(game.cast(slot, from, target)).toBeTruthy();
        if (floor === 'cave') expect(game.cast(slot, from, 0)).toBeTruthy();
        expect(game.cast(slot, distant, 0)).toBeTruthy();
        game.targets[0].hp = 0;
        expect(game.cast(slot, from, 0)).toBeTruthy();
        expect(game.hero).toEqual(snapshot);
        expect(game.remaining(slot)).toBe(0);
        expect(game.drain()).toEqual([]);
      }
    },
  );

  it('spends the shield before capping damage to the remaining HP, then breaks on the next hit', () => {
    const game = priest();
    const ally = game.targets[0];
    ally.hp = 4;
    const damage = previewHit('light', ally.affinities).damage;
    expect(game.cast(2, from, 0)).toBeNull();
    expect(ally).toMatchObject({ absorb: 32, shieldMs: 7000 });
    expect(game.hero.shield).toBeNull();
    expect(game.drain()).toEqual([{ type: 'cast', id: 'ward', target: 0, delay: 0 }]);
    expect(game.cast(0, from, 0)).toBeNull();
    game.update(800, from);
    expect(ally).toMatchObject({ hp: 4, absorb: 32 - damage });
    expect(game.drain()).toContainEqual(
      expect.objectContaining({ type: 'hit', amount: 0, absorbed: damage }),
    );
    expect(game.cast(0, from, 0)).toBeNull();
    game.update(800, from);
    expect(ally).toMatchObject({ hp: 0, absorb: 0, shieldMs: 0 });
    expect(game.drain()).toContainEqual(
      expect.objectContaining({ type: 'hit', amount: 4, absorbed: 32 - damage }),
    );
    game.update(3000, from);
    expect(ally).toMatchObject({ hp: ally.maxHp, absorb: 0 });
  });

  it('keeps the ward bound to the recipient across class changes and counts time away', () => {
    const game = priest();
    expect(game.cast(2, from, 0)).toBeNull();
    game.select(2);
    game.update(1000, from);
    expect(game.hero.shield).toBeNull();
    expect(game.targets[0]).toMatchObject({ absorb: 32, shieldMs: 6000 });
    const cave = priest('cave');
    cave.resumeFrom(game);
    cave.update(5999, { x: 30, y: 30 });
    game.resumeFrom(cave);
    expect(game.targets[0]).toMatchObject({ absorb: 32, shieldMs: 1 });
    game.update(1, from);
    expect(game.targets[0]).toMatchObject({ absorb: 0, shieldMs: 0 });
  });

  it('protects just the warded player when an area attack also hits a practice target', () => {
    const game = priest();
    expect(game.cast(2, from, 0)).toBeNull();
    game.select(3);
    expect(game.cast(1, from, 1)).toBeNull();
    game.update(650, from);
    const [ally, practice] = game.targets;
    const damage = previewHit('rain', ally.affinities).damage;
    expect(practice.hp).toBe(practice.maxHp - damage);
    expect(ally.hp).toBe(ally.maxHp - (damage - 32));
    expect(ally.absorb).toBe(0);
  });

  it('permits aiming at an occupied tile but cannot heal through an intervening wall', () => {
    const game = new Training([dummy], 'surface', undefined, (x) => x !== 7 && x !== dummy.x);
    game.select(1);
    game.targets[0].hp -= 10;
    expect(game.cast(1, from, 0)).toBeTruthy();
    expect(game.remaining(1)).toBe(0);
    expect(game.hero.mp).toBe(game.hero.maxMp);
    expect(game.cast(1, { x: 8, y: 5 }, 0)).toBeNull();
    expect(game.targets[0].hp).toBe(game.targets[0].maxHp);
  });

  it('keeps the warrior heal and mage mana shield personal', () => {
    const game = priest();
    const ally = game.targets[0];
    ally.hp -= 10;
    game.select(0);
    game.hero.hp -= 10;
    expect(game.cast(1, from, 0)).toBeTruthy();
    expect(ally.hp).toBe(ally.maxHp - 10);
    expect(game.cast(1, from, -1)).toBeNull();
    game.select(2);
    expect(game.cast(3, from, 0)).toBeTruthy();
    expect(ally.absorb).toBe(0);
    expect(game.cast(3, from, -1)).toBeNull();
  });
});

describe('Targeted casts while moving', () => {
  it('casts past the side targets from the Havenreach starting tile without moving', () => {
    const { encounter, motion } = new Expedition().active;
    encounter.select(1);
    const { battle } = encounter;
    const ally = battle.targets[battle.partner];
    ally.hp -= 70;
    encounter.focusSupport(battle.partner);
    expect(encounter.request(1)).toBeNull();
    expect(encounter.request(2)).toBeNull();
    expect(motion.target).toBeNull();
    expect(ally).toMatchObject({ hp: ally.maxHp - 10, absorb: 32 });
  });

  function approach() {
    const motion = new Motion(distant, (x, y) => y === 5 && x >= 0 && x < dummy.x);
    const encounter = new Encounter(motion, [dummy]);
    encounter.select(1);
    encounter.battle.targets[0].hp -= 10;
    return { motion, encounter, battle: encounter.battle };
  }

  it('aims attacks and support independently and resets support when changing heroes', () => {
    const motion = new Motion(from, () => true);
    const encounter = new Encounter(motion, [dummy, side]);
    encounter.select(1);
    const { battle } = encounter;
    battle.targets[0].hp -= 10;
    encounter.focusSupport(0);
    expect(battle.drain()).toEqual([]);
    expect(encounter.request(0, 1)).toBeNull();
    expect(encounter.request(1)).toBeNull();
    expect(battle.targets[0].hp).toBe(battle.targets[0].maxHp);
    expect(encounter.target).toBe(1);
    expect(encounter.supportTarget).toBe(0);
    expect(battle.drain()).toMatchObject([
      { type: 'cast', id: 'light', target: 1 },
      { type: 'cast', id: 'heal', target: 0 },
      { type: 'heal', target: 0, amount: 10 },
    ]);
    encounter.select(3);
    encounter.select(1);
    expect(encounter.supportTarget).toBe(-1);
  });

  it('walks into range once, then defaults to self when no recipient is specified', () => {
    const { motion, encounter, battle } = approach();
    expect(encounter.request(1, 0)).toBeNull();
    expect(motion.target).toEqual(from);
    expect(battle.remaining(1)).toBe(0);
    expect(battle.hero.mp).toBe(battle.hero.maxMp);
    encounter.update(1000);
    expect(motion.tile).toEqual(from);
    expect(battle.targets[0].hp).toBe(battle.targets[0].maxHp);
    expect(encounter.request(2)).toBeNull();
    expect(battle.hero.shield).toBe('ward');
    expect(battle.targets[0].absorb).toBe(0);
  });

  it('cancels an approach without spending mana or casting later', () => {
    const { motion, encounter, battle } = approach();
    expect(encounter.request(1, 0)).toBeNull();
    encounter.update(100);
    encounter.cancel();
    encounter.update(2000);
    expect(motion.target).toBeNull();
    expect(battle.remaining(1)).toBe(0);
    expect(battle.hero.mp).toBe(battle.hero.maxMp);
    expect(battle.drain()).toEqual([]);
  });

  it('cancels the original spell if the priest changes the recipient on the way', () => {
    const { motion, encounter, battle } = approach();
    encounter.focusSupport(battle.partner);
    expect(encounter.request(2)).toBeNull();
    expect(motion.target).toEqual(from);
    encounter.update(100);
    encounter.focusSupport(-1);
    encounter.update(2000);
    expect(battle.targets[0].absorb).toBe(0);
    expect(battle.hero.shield).toBeNull();
    expect(battle.hero.mp).toBe(battle.hero.maxMp);
    expect(battle.drain()).toEqual([]);
  });
});
