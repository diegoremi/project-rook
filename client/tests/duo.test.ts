import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dragonStats } from '../src/explore/dragons';
import { DuoWorld, type Frame } from '../src/explore/duo';
import { cavern, surface } from '../src/explore/havenreach';
import { ALLY, WARD_ABSORB } from '../src/explore/training';

const STEP = 40;
const gear = { attack: 0, defense: 0, speed: 0 };

function pair() {
  const world = new DuoWorld();
  const warrior = world.join()!;
  const priest = world.join()!;
  function step() {
    const frames = world.tick(STEP);
    return { first: frames.get(warrior)!, second: frames.get(priest)! };
  }
  function until(done: (a: Frame, b: Frame) => boolean, limit = 15000) {
    for (let ms = 0; ms < limit; ms += STEP) {
      const frames = step();
      if (done(frames.first, frames.second)) return frames;
    }
    throw Error('Duo did not reach the expected state in ' + limit + ' simulated milliseconds');
  }
  function descend() {
    world.command(priest, { type: 'follow' });
    world.command(warrior, { type: 'stairs' });
    return until((a, b) => a.me.below && b.me.below);
  }
  return { world, warrior, priest, step, until, descend };
}

describe('Two tabs in one Havenreach world', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });
  afterEach(() => vi.restoreAllMocks());

  it('limits the room to two different seats and keeps class selection and movement independent', () => {
    const { world, warrior, priest, step } = pair();
    expect(world.join()).toBeNull();
    expect(warrior).not.toBe(priest);
    const { first, second } = step();
    expect(first.me.selected).toBe(0);
    expect(second.me.selected).toBe(1);
    expect(first.peer).toEqual(second.me);
    expect(second.peer).toEqual(first.me);

    world.command(priest, { type: 'select', index: 2, gear });
    world.command(warrior, { type: 'steer', x: 0, y: -1 });
    const moving = step();
    expect(moving.first.me.position.y).toBeLessThan(surface.spawn.y);
    expect(moving.first.me.selected).toBe(0);
    expect(moving.second.me.position).toEqual(surface.spawn);
    expect(moving.first.peer?.selected).toBe(2);
    expect(moving.second.peer).toEqual(moving.first.me);
  });

  it('wards the new hero after a class change in the same tick and keeps cooldowns private', () => {
    const { world, warrior, priest, step } = pair();
    world.command(priest, { type: 'focus', target: ALLY });
    world.command(warrior, { type: 'select', index: 2, gear });
    world.command(priest, { type: 'cast', slot: 2 });
    const { first, second } = step();
    expect(first.me.hero.shield).toBe('ward');
    expect(second.peer).toEqual(first.me);
    expect(first.battle.cooldowns).toEqual([0, 0, 0, 0]);
    expect(second.battle.cooldowns).toHaveLength(3);
    expect(second.battle.cooldowns[2]).toBeGreaterThan(0);
    world.command(warrior, { type: 'select', index: 0, gear });
    expect(step().first.me.hero.shield).toBeNull();
  });

  it('follows down and back up, allowing support only on the same floor', () => {
    const { world, warrior, priest, until, step } = pair();
    world.command(priest, { type: 'follow' });
    expect(step().second.recipient).toBe(ALLY);
    world.command(warrior, { type: 'stairs' });
    const apart = until((a, b) => a.me.below && !b.me.below);
    expect(apart.second.recipient).toBe(-1);
    world.command(priest, { type: 'cast', slot: 2, target: ALLY });
    const blocked = step();
    expect(blocked.first.me.hero.shield).toBeNull();
    expect(blocked.second.me.hero.mp).toBe(blocked.second.me.hero.maxMp);
    expect(blocked.second.events).toEqual([]);

    const together = until((a, b) => a.me.below && b.me.below);
    expect(together.first.me.tile).toEqual(cavern.landing);
    expect(together.second.me.tile).toEqual(cavern.landing);
    expect(together.second.recipient).toBe(ALLY);
    world.command(warrior, { type: 'stairs' });
    const home = until((a, b) => !a.me.below && !b.me.below);
    expect(home.first.me.tile).toEqual(surface.landing);
    expect(home.second.me.tile).toEqual(surface.landing);
    expect(home.second.following).toBe(true);
    expect(home.second.recipient).toBe(ALLY);
    const idle = step();
    expect(idle.first.me).toMatchObject({ below: false, tile: surface.landing });
    expect(idle.second.me).toMatchObject({ below: false, tile: surface.landing });
  });

  it.each([0, 1])(
    'uses whirl from the stairs against the dragon pursuing the priest in lair %i',
    (target) => {
      const { world, warrior, priest, descend, until, step } = pair();
      descend();
      world.command(priest, { type: 'auto', target });
      const chase = until((a) => a.battle.aggro?.[target] === priest);
      expect(chase.first.me.tile).toEqual(cavern.landing);
      world.command(warrior, { type: 'cast', slot: 2 });
      expect(step().first.target).toBe(target);
      const hit = until((a) => a.events.some((e) => e.type === 'hit' && e.id === 'whirl'));
      expect(hit.first.battle.targets[1 - target].hp).toBe(
        hit.first.battle.targets[1 - target].maxHp,
      );
      const rescue = until((a) => a.battle.aggro?.[target] === warrior, 100);
      expect(rescue.second.battle.aggro).toEqual(rescue.first.battle.aggro);
      expect(rescue.second.battle.aggro?.[1 - target]).toBeNull();
    },
  );

  it('respects an explicit choice of lair when using whirl', () => {
    const { world, warrior, priest, descend, until, step } = pair();
    descend();
    world.command(priest, { type: 'auto', target: 0 });
    until((a) => a.battle.aggro?.[0] === priest);
    world.command(warrior, { type: 'auto', target: 1 });
    world.command(warrior, { type: 'cast', slot: 2 });
    expect(step().first.target).toBe(1);
    world.command(warrior, { type: 'cast', slot: 2, target: 0 });
    expect(step().first.target).toBe(0);
  });

  it('shows the same hit, heal and ward on both sides during a real dragon fight', () => {
    const { world, warrior, priest, descend, until } = pair();
    descend();
    world.command(warrior, { type: 'auto', target: 0 });
    const hurt = until((a) => a.me.hero.hp < a.me.hero.maxHp);
    const missing = hurt.first.me.hero.maxHp - hurt.first.me.hero.hp;
    const priestHp = hurt.second.me.hero.hp;
    expect(hurt.first.battle.aggro).toEqual([warrior, null]);
    expect(hurt.second.battle.aggro).toEqual(hurt.first.battle.aggro);
    expect(hurt.second.dragons).toEqual(hurt.first.dragons);
    expect(hurt.first.dragons).toContainEqual(
      expect.objectContaining({ type: 'damage', victim: warrior, damage: missing }),
    );
    expect(hurt.second.peer?.hero.hp).toBe(hurt.first.me.hero.hp);
    expect(hurt.first.auto).toBe(true);
    expect(hurt.second.recipient).toBe(ALLY);

    world.command(priest, { type: 'cast', slot: 1 });
    const healed = until((a) => a.other.some((e) => e.type === 'heal'));
    expect(healed.first.other).toEqual(healed.second.events);
    expect(healed.second.events).toContainEqual({ type: 'heal', target: ALLY, amount: missing });
    expect(healed.first.me.hero.hp).toBe(healed.first.me.hero.maxHp);
    expect(healed.second.me.hero.hp).toBe(priestHp);
    expect(healed.second.battle.cooldowns[1]).toBeGreaterThan(0);
    expect(healed.first.battle.cooldowns[1]).toBe(0);

    world.command(priest, { type: 'cast', slot: 2 });
    const ward = until((a) => a.me.hero.shield === 'ward');
    expect(ward.second.me.hero.shield).toBeNull();
    expect(ward.second.peer?.hero.absorb).toBe(WARD_ABSORB);
    expect(ward.first.other).toContainEqual(expect.objectContaining({ id: 'ward', target: ALLY }));
    const protectedHit = until((a) =>
      a.dragons.some((e) => e.type === 'damage' && e.victim === warrior && e.absorbed > 0),
    );
    expect(protectedHit.first.me.hero.hp).toBe(protectedHit.first.me.hero.maxHp);
    expect(protectedHit.first.me.hero.absorb).toBe(WARD_ABSORB - dragonStats[0].claw);
    expect(protectedHit.second.peer?.hero).toEqual(protectedHit.first.me.hero);
    expect(protectedHit.first.auto).toBe(true);
    expect(protectedHit.second.battle.aggro).toEqual([warrior, null]);
    expect(protectedHit.second.following).toBe(true);
  });

  it('can heal and ward on the same step without allowing PvP or changing attack focus', () => {
    const { world, warrior, priest, descend, step, until } = pair();
    descend();
    world.command(warrior, { type: 'auto', target: 0 });
    const hurt = until((a) => a.me.hero.hp < a.me.hero.maxHp);
    expect(hurt.second.recipient).toBe(ALLY);
    world.command(priest, { type: 'cast', slot: 1, target: ALLY });
    world.command(priest, { type: 'cast', slot: 2, target: ALLY });
    const { first, second } = step();
    expect(first.me.hero.hp).toBe(first.me.hero.maxHp);
    expect(first.me.hero.absorb).toBe(WARD_ABSORB);
    expect(second.events.filter((e) => e.type === 'cast')).toHaveLength(2);
    expect(second.following).toBe(true);
    expect(second.target).toBe(0);
    world.command(priest, { type: 'cast', slot: 0, target: ALLY });
    const blocked = step();
    expect(blocked.second.events).toEqual([]);
    expect(blocked.second.battle.cooldowns[0]).toBe(0);
  });

  it('joins a fight already in progress and waits for support range before spending mana', () => {
    const { world, warrior, priest, step, until } = pair();
    world.command(warrior, { type: 'stairs' });
    until((a) => a.me.below);
    world.command(warrior, { type: 'cast', slot: 0, target: 0 });
    const strike = until((a) => a.events.some((e) => e.type === 'hit'));
    expect(strike.second.me.below).toBe(false);
    expect(strike.second.other).toEqual([]);
    expect(strike.second.dragons).toEqual([]);
    const dragonHp = strike.first.battle.targets[0].hp;
    world.command(priest, { type: 'follow' });
    const arrival = until((_, b) => b.me.below);
    expect(arrival.second.battle.targets[0].hp).toBe(dragonHp);
    expect(arrival.second.recipient).toBe(ALLY);
    world.command(priest, { type: 'cast', slot: 2 });
    const walking = step();
    expect(walking.second.goal).not.toBeNull();
    expect(walking.second.me.hero.mp).toBe(walking.second.me.hero.maxMp);
    expect(walking.second.battle.cooldowns[2]).toBe(0);
    const { first, second } = until((a) => a.me.hero.shield === 'ward');
    expect(second.me.hero.mp).toBeLessThan(second.me.hero.maxMp);
    expect(second.battle.cooldowns[2]).toBeGreaterThan(0);
    expect(Math.abs(first.me.tile.x - second.me.tile.x)).toBeLessThanOrEqual(5);
    expect(Math.abs(first.me.tile.y - second.me.tile.y)).toBeLessThanOrEqual(5);
  });

  it('resolves both attackers against one dragon, awards one drop and respawns once', () => {
    const { world, warrior, priest, descend, until } = pair();
    const initial = descend().first.battle.targets[0].maxHp;
    world.command(warrior, { type: 'auto', target: 0 });
    world.command(priest, { type: 'auto', target: 0 });
    let damage = 0;
    const attacks = new Set<string>();
    const drops: Frame['drops'] = [];
    const defeated = until((a, b) => {
      for (const event of [...a.events, ...b.events]) {
        if (event.type !== 'hit') continue;
        attacks.add(event.id);
        damage += event.amount;
      }
      drops.push(...a.drops, ...b.drops);
      if (a.events.length || b.events.length) {
        expect(a.events).toEqual(b.other);
        expect(b.events).toEqual(a.other);
        expect(a.battle.targets[0].hp).toBe(initial - damage);
        expect(b.battle.targets[0].hp).toBe(initial - damage);
      }
      return a.dragons.some((event) => event.type === 'defeat');
    });
    expect(attacks).toEqual(new Set(['slash', 'light']));
    expect(damage).toBe(initial);
    expect(defeated.first.auto || defeated.second.auto).toBe(false);
    expect(defeated.second.dragons).toEqual(defeated.first.dragons);
    expect(drops).toHaveLength(1);
    expect(drops[0]).toMatchObject({ source: 0, tile: defeated.first.battle.targets[0].tile });
    let elapsed = 0;
    const revived = until((a, b) => {
      elapsed += STEP;
      drops.push(...a.drops, ...b.drops);
      return a.dragons.some((event) => event.type === 'respawn' && event.source === 0);
    }, dragonStats[0].respawn + STEP);
    expect(elapsed).toBeGreaterThanOrEqual(drops[0].remaining);
    expect(elapsed).toBeLessThan(drops[0].remaining + STEP);
    expect(revived.second.dragons).toEqual(revived.first.dragons);
    expect(revived.first.battle.targets[0].hp).toBe(initial);
    expect(revived.second.battle.targets[0].hp).toBe(initial);
    expect(drops).toHaveLength(1);
  });

  it('rejects friendly fire and cancels the old target when a new tab takes the empty seat', () => {
    const { world, warrior, priest, step } = pair();
    world.command(priest, { type: 'cast', slot: 0, target: ALLY });
    const { first, second } = step();
    expect(second.events).toEqual([]);
    expect(first.me.hero.hp).toBe(first.me.hero.maxHp);
    expect(second.battle.cooldowns[0]).toBe(0);
    world.command(priest, { type: 'follow' });
    expect(step().second.recipient).toBe(ALLY);
    world.leave(warrior);
    const alone = world.tick(STEP);
    expect(alone.size).toBe(1);
    expect(alone.get(priest)).toMatchObject({ peer: undefined, following: false, recipient: -1 });
    const replacement = world.join();
    expect(replacement).not.toBeNull();
    expect(replacement).not.toBe(warrior);
    world.command(warrior, { type: 'stairs' });
    const fresh = world.tick(STEP);
    expect(fresh.get(priest)?.peer?.id).toBe(replacement);
    expect(fresh.get(priest)?.recipient).toBe(-1);
    expect(fresh.get(replacement!)?.goal).toBeNull();
  });
});
