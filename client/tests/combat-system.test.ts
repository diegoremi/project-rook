import { describe, it, expect } from 'vitest';
import { CombatSystem, computeDamage } from '../src/game/combat/CombatSystem';
import type { Combatant } from '../src/game/combat/CombatSystem';

function combatant(overrides: Partial<Combatant> = {}): Combatant {
  return {
    id: overrides.id ?? 'attacker',
    position: overrides.position ?? { tileX: 5, tileY: 5 },
    direction: overrides.direction ?? 'right',
    health: overrides.health ?? 100,
    maxHealth: overrides.maxHealth ?? 100,
    attack: overrides.attack ?? 10,
    defense: overrides.defense ?? 0,
    isAlive: overrides.isAlive ?? true,
  };
}

describe('CombatSystem', () => {
  it('hits a target standing in front of the attacker', () => {
    const system = new CombatSystem({ cooldownMs: 1000 });
    const attacker = combatant({ id: 'p', direction: 'right', attack: 12 });
    const target = combatant({ id: 's', position: { tileX: 6, tileY: 5 }, health: 30, maxHealth: 30, defense: 0 });
    const outcome = system.resolveAttack(attacker, [target], 0);
    expect(outcome.hit).toBe(true);
    expect(outcome.targetId).toBe('s');
    expect(outcome.damage).toBe(12);
    expect(outcome.remainingHealth).toBe(18);
  });

  it('respects the cooldown between attacks', () => {
    const system = new CombatSystem({ cooldownMs: 1000 });
    const attacker = combatant({ id: 'p', direction: 'right' });
    const target = combatant({ id: 's', position: { tileX: 6, tileY: 5 } });
    system.resolveAttack(attacker, [target], 0);
    const second = system.resolveAttack(attacker, [target], 500);
    expect(second.hit).toBe(false);
    expect(second.reason).toBe('cooldown');
  });

  it('lets a new attack land after the cooldown elapses', () => {
    const system = new CombatSystem({ cooldownMs: 1000 });
    const attacker = combatant({ id: 'p', direction: 'right' });
    const target = combatant({ id: 's', position: { tileX: 6, tileY: 5 } });
    system.resolveAttack(attacker, [target], 0);
    const second = system.resolveAttack(attacker, [target], 1000);
    expect(second.hit).toBe(true);
  });

  it('reports no-target when the tile in front is empty', () => {
    const system = new CombatSystem({ cooldownMs: 1000 });
    const attacker = combatant({ id: 'p', direction: 'left' });
    const outcome = system.resolveAttack(attacker, [], 0);
    expect(outcome.hit).toBe(false);
    expect(outcome.reason).toBe('no-target');
  });

  it('refuses to attack from a dead attacker', () => {
    const system = new CombatSystem({ cooldownMs: 1000 });
    const attacker = combatant({ id: 'p', isAlive: false, direction: 'right' });
    const target = combatant({ id: 's', position: { tileX: 6, tileY: 5 } });
    const outcome = system.resolveAttack(attacker, [target], 0);
    expect(outcome.hit).toBe(false);
    expect(outcome.reason).toBe('attacker-dead');
  });

  it('ignores dead targets standing in front of the attacker', () => {
    const system = new CombatSystem({ cooldownMs: 1000 });
    const attacker = combatant({ id: 'p', direction: 'right' });
    const target = combatant({ id: 's', position: { tileX: 6, tileY: 5 }, isAlive: false });
    const outcome = system.resolveAttack(attacker, [target], 0);
    expect(outcome.hit).toBe(false);
    expect(outcome.reason).toBe('no-target');
  });

  it('tracks remaining cooldown time', () => {
    const system = new CombatSystem({ cooldownMs: 1000 });
    const attacker = combatant({ id: 'p', direction: 'right' });
    const target = combatant({ id: 's', position: { tileX: 6, tileY: 5 } });
    system.resolveAttack(attacker, [target], 0);
    expect(system.remainingCooldownMs(300)).toBe(700);
    expect(system.remainingCooldownMs(1000)).toBe(0);
  });

  it('canAttack flips from false to true across the cooldown boundary', () => {
    const system = new CombatSystem({ cooldownMs: 1000 });
    const attacker = combatant({ id: 'p', direction: 'right' });
    const target = combatant({ id: 's', position: { tileX: 6, tileY: 5 } });
    system.resolveAttack(attacker, [target], 0);
    expect(system.canAttack(500)).toBe(false);
    expect(system.canAttack(1500)).toBe(true);
  });
});

describe('computeDamage', () => {
  it('subtracts half the defence, rounded down, with a 1-damage minimum', () => {
    expect(computeDamage(12, 0)).toBe(12);
    expect(computeDamage(12, 4)).toBe(10);
    expect(computeDamage(12, 22)).toBe(1);
    expect(computeDamage(0, 0)).toBe(1);
  });
});
