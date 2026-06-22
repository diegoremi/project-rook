import { describe, it, expect } from 'vitest';
import { resolveCombatInputKey } from '../src/input/combat-input';

describe('resolveCombatInputKey', () => {
  it('returns attack when Space is pressed and a target exists', () => {
    expect(resolveCombatInputKey(' ', true)).toBe('attack');
  });

  it('returns none when Space is pressed but no target exists', () => {
    expect(resolveCombatInputKey(' ', false)).toBe('none');
  });

  it('returns attack when Spacebar key is pressed and target exists', () => {
    expect(resolveCombatInputKey('Space', true)).toBe('attack');
  });

  it('returns cycle-target when Tab is pressed', () => {
    expect(resolveCombatInputKey('Tab', false)).toBe('cycle-target');
    expect(resolveCombatInputKey('Tab', true)).toBe('cycle-target');
  });

  it('returns none for other keys', () => {
    expect(resolveCombatInputKey('a', false)).toBe('none');
    expect(resolveCombatInputKey('Enter', true)).toBe('none');
    expect(resolveCombatInputKey('w', false)).toBe('none');
  });
});
