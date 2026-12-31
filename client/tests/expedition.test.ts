import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { Bags } from '../src/explore/bags';
import { Expedition } from '../src/explore/expedition';
import { cavern, lairs, surface } from '../src/explore/havenreach';

function finishRoute(game: Expedition) {
  const { motion, encounter } = game.active;
  for (let frame = 0; motion.target && frame < 200; frame++) {
    const feedback = encounter.update(100);
    if (feedback) throw new Error(feedback);
    if (motion.target && game.atStairs()) throw new Error('Stairs interrupted a route');
  }
  expect(motion.target).toBeNull();
  expect(motion.moving).toBe(false);
}

function takeStairs(game: Expedition) {
  const destination = game.below ? surface : cavern;
  expect(game.useStairs()).toBe(true);
  expect(game.atStairs()).toBe(false);
  finishRoute(game);
  expect(game.active.motion.tile).toEqual(game.active.world.stair);
  expect(game.atStairs()).toBe(true);
  game.changeFloor();
  expect(game.active.world).toBe(destination);
  expect(game.active.motion.tile).toEqual(destination.landing);
  expect(game.active.motion.moving).toBe(false);
  expect(game.active.motion.target).toBeNull();
  expect(game.atStairs()).toBe(false);
}

describe('Havenreach and the dragon caverns', () => {
  it('takes the selected hero down and brings a different hero back with their shield', () => {
    const game = new Expedition();
    expect(game.active.world).toBe(surface);
    expect(game.active.motion.tile).toEqual(surface.spawn);
    game.active.encounter.select(3);
    takeStairs(game);
    const { encounter } = game.active;
    expect(encounter.battle.selected).toBe(3);
    expect(encounter.battle.targets.map((enemy) => enemy.tile)).toEqual(lairs);
    encounter.select(1);
    expect(encounter.request(2)).toBeNull();
    takeStairs(game);
    const { battle } = game.active.encounter;
    expect(battle.selected).toBe(1);
    expect(battle.hero.shield).toBe('ward');
    expect(battle.remaining(2)).toBeGreaterThan(0);
  });

  it('crosses the stair tile on a route from the western to the eastern lair', () => {
    const game = new Expedition();
    takeStairs(game);
    const { motion, encounter } = game.active;
    const { x, y } = cavern.stair;
    expect(motion.goTo(x - 1, y)).toBe(true);
    finishRoute(game);
    expect(motion.goTo(x + 1, y)).toBe(true);
    encounter.update(200);
    expect(motion.tile).toEqual(cavern.stair);
    expect(game.atStairs()).toBe(false);
    finishRoute(game);
    expect(motion.tile).toEqual({ x: x + 1, y });
    expect(game.atStairs()).toBe(false);
  });

  it.each([0, 1])('walks into range and opens dragon %i after combat and on return', (index) => {
    const bags = new Bags(() => {});
    const game = new Expedition(() => bags.corpses);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    onTestFinished(() => {
      bags.dispose();
      vi.restoreAllMocks();
      localStorage.clear();
    });
    game.active.encounter.select(3);
    bags.select(3);
    takeStairs(game);
    const { encounter } = game.active;
    const { battle } = encounter;
    expect(game.approachBody(index)).toBe(false);
    for (let shot = 0; shot < 20 && battle.targets[index].hp; shot++) {
      expect(encounter.request(0, index)).toBeNull();
      finishRoute(game);
      encounter.update(battle.skills[0].cooldown);
    }
    const defeats = battle.drainDragonEvents().filter((event) => event.type === 'defeat');
    const location = battle.targets[index].tile;
    expect(defeats).toEqual([{ type: 'defeat', source: index, tile: location }]);
    expect(location).not.toEqual(lairs[index]);
    const id = bags.drop(index, location);
    expect(id).toBe(index);

    function openBody() {
      expect(game.approachBody(index)).toBe(true);
      if (game.active.motion.target) expect(game.arrive()).toBeNull();
      finishRoute(game);
      expect(game.withinReach(index)).toBe(true);
      const body = game.arrive();
      expect(body).toBe(index);
      if (body !== null) bags.openCorpse(body);
      expect(bags.searching).toBe(index);
      expect(game.arrive()).toBeNull();
    }
    openBody();
    bags.close();
    takeStairs(game);
    expect(game.withinReach(index)).toBe(false);
    expect(game.approachBody(index)).toBe(false);
    game.active.encounter.update(31000);
    takeStairs(game);
    expect(battle.targets[index].hp).toBe(battle.targets[index].maxHp);
    expect(bags.corpses[0].tile).toEqual(location);
    openBody();
  });

  it('forgets a cancelled search even if the player later walks to the same spot', () => {
    const game = new Expedition(() => [{ id: 1, source: 1, tile: lairs[1] }]);
    game.restoreRespawn(1, 30000);
    takeStairs(game);
    const { motion, encounter } = game.active;
    expect(game.approachBody(1)).toBe(true);
    const destination = motion.target!;
    encounter.update(100);
    game.cancel();
    motion.stop();
    expect(motion.goTo(destination.x, destination.y)).toBe(true);
    finishRoute(game);
    expect(game.withinReach(1)).toBe(true);
    expect(game.arrive()).toBeNull();
    expect(game.approachBody(1)).toBe(true);
    expect(game.arrive()).toBe(1);
  });
});
