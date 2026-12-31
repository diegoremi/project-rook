import { computeDamage } from '../game/combat/CombatSystem';

const attacks = {
  slash: { power: 34, element: 'physical' },
  whirl: { power: 46, element: 'physical' },
  light: { power: 30, element: 'light' },
  arcane: { power: 31, element: 'arcane' },
  fire: { power: 64, element: 'fire' },
  ice: { power: 37, element: 'ice' },
  arrow: { power: 32, element: 'physical' },
  rain: { power: 44, element: 'physical' },
} as const;

const rules = {
  neutral: { multiplier: 1, chance: 0.1 },
  weak: { multiplier: 2, chance: 0.3 },
  resistant: { multiplier: 0.05, chance: 0 },
};
const CRITICAL_MULTIPLIER = 1.5;
const BASE_DEFENSE = 4;

export type Attack = keyof typeof attacks;
type Element = (typeof attacks)[Attack]['element'];
export type Affinity = keyof typeof rules;
export type Affinities = Readonly<Partial<Record<Element, Affinity>>>;

export function isAttack(id: string): id is Attack {
  return Object.hasOwn(attacks, id);
}

// Preview and actual hits use the same post-defense numbers. Only the final
// damage is rounded, and resistance still allows a point of chip damage.
export function previewHit(id: Attack, affinities: Affinities, attackBonus = 0) {
  const { power, element } = attacks[id];
  const affinity = affinities[element] ?? 'neutral';
  const { multiplier, chance } = rules[affinity];
  const raw = computeDamage(power + attackBonus, BASE_DEFENSE) * multiplier;
  const damage = Math.max(1, Math.round(raw));
  const criticalDamage = chance ? Math.max(1, Math.round(raw * CRITICAL_MULTIPLIER)) : null;
  return { affinity, multiplier, chance, damage, criticalDamage };
}

export function resolveHit(
  id: Attack,
  victim: { hp: number; affinities: Affinities },
  roll: () => number,
  attackBonus = 0,
) {
  const { affinity, chance, damage, criticalDamage } = previewHit(
    id,
    victim.affinities,
    attackBonus,
  );
  const critical = criticalDamage !== null && roll() < chance;
  const amount = Math.min(victim.hp, critical ? criticalDamage : damage);
  return { affinity, critical, amount };
}
