/**
 * Pure combat math.
 *
 * `CombatSystem` is a value object: it computes damage, validates
 * cooldowns, and resolves an attack against the targeted monster. It
 * does not touch Phaser — the scene wraps the result in sprites,
 * tweens and sound effects.
 *
 * Cooldown is measured in milliseconds of game time and tracked
 * independently of Phaser's clock so the same code can be unit-tested
 * with a fake clock.
 */

import type { TilePosition } from '../types/GridTypes';
import type { DirectionName } from '../movement/Direction';
import { getTileInFront } from '../movement/Direction';

export interface Combatant {
  readonly id: string;
  readonly position: TilePosition;
  readonly direction: DirectionName;
  readonly health: number;
  readonly maxHealth: number;
  readonly attack: number;
  readonly defense: number;
  readonly isAlive: boolean;
}

export interface AttackOutcome {
  readonly hit: boolean;
  readonly damage: number;
  readonly remainingHealth: number;
  readonly targetId: string | null;
  readonly reason?: string;
}

export class CombatSystem {
  private readonly cooldownMs: number;
  private lastAttackAt: number;
  private clock: () => number;

  constructor(options: { cooldownMs: number; clock?: () => number }) {
    this.cooldownMs = options.cooldownMs;
    this.clock = options.clock ?? (() => Date.now());
    this.lastAttackAt = -Infinity;
  }

  public canAttack(now: number = this.clock()): boolean {
    return now - this.lastAttackAt >= this.cooldownMs;
  }

  public remainingCooldownMs(now: number = this.clock()): number {
    return Math.max(0, this.cooldownMs - (now - this.lastAttackAt));
  }

  /**
   * Resolves a melee attack from the given attacker.
   *
   * The target is the monster (if any) standing on the tile directly
   * in front of the attacker. If no target is in range, the outcome
   * records `hit: false` with a `reason`; cooldowns still elapse so
   * spamming the button does not let the player bypass the recovery
   * window.
   */
  public resolveAttack(
    attacker: Combatant,
    targets: ReadonlyArray<Combatant>,
    now: number = this.clock(),
  ): AttackOutcome {
    if (!attacker.isAlive) {
      return { hit: false, damage: 0, remainingHealth: 0, targetId: null, reason: 'attacker-dead' };
    }
    if (!this.canAttack(now)) {
      return { hit: false, damage: 0, remainingHealth: 0, targetId: null, reason: 'cooldown' };
    }
    this.lastAttackAt = now;

    const targetTile: TilePosition = getTileInFront(attacker.position, attacker.direction);
    const target = targets.find((t) =>
      t.isAlive && t.position.tileX === targetTile.tileX && t.position.tileY === targetTile.tileY,
    );
    if (!target) {
      return { hit: false, damage: 0, remainingHealth: 0, targetId: null, reason: 'no-target' };
    }

    const damage = computeDamage(attacker.attack, target.defense);
    const remainingHealth = Math.max(0, target.health - damage);
    return {
      hit: true,
      damage,
      remainingHealth,
      targetId: target.id,
    };
  }
}

/**
 * Damage formula. Plain subtraction with a 1-damage minimum so a long
 * fight against a high-defense enemy does not stall forever. This is
 * the same shape the eventual server will use — it is intentionally
 * symmetrical so client and server agree.
 */
export function computeDamage(attackerAttack: number, targetDefense: number): number {
  const raw = Math.max(1, attackerAttack - Math.floor(targetDefense / 2));
  return raw;
}
