import { describe, it, expect } from 'vitest';
import { mapKeyToDirection, MOVEMENT_KEYS } from '../src/input/movement-input';

describe('mapKeyToDirection', () => {
  it('maps W to North', () => {
    expect(mapKeyToDirection('KeyW')).toBe('North');
  });

  it('maps ArrowUp to North', () => {
    expect(mapKeyToDirection('ArrowUp')).toBe('North');
  });

  it('maps S to South', () => {
    expect(mapKeyToDirection('KeyS')).toBe('South');
  });

  it('maps ArrowDown to South', () => {
    expect(mapKeyToDirection('ArrowDown')).toBe('South');
  });

  it('maps D to East', () => {
    expect(mapKeyToDirection('KeyD')).toBe('East');
  });

  it('maps ArrowRight to East', () => {
    expect(mapKeyToDirection('ArrowRight')).toBe('East');
  });

  it('maps A to West', () => {
    expect(mapKeyToDirection('KeyA')).toBe('West');
  });

  it('maps ArrowLeft to West', () => {
    expect(mapKeyToDirection('ArrowLeft')).toBe('West');
  });

  it('returns null for non-movement keys', () => {
    expect(mapKeyToDirection('KeyE')).toBeNull();
    expect(mapKeyToDirection('Space')).toBeNull();
    expect(mapKeyToDirection('Enter')).toBeNull();
  });

  it('returns null for empty string', () => {
    expect(mapKeyToDirection('')).toBeNull();
  });
});

describe('MOVEMENT_KEYS', () => {
  it('contains all WASD and arrow key codes', () => {
    expect(MOVEMENT_KEYS).toContain('KeyW');
    expect(MOVEMENT_KEYS).toContain('KeyA');
    expect(MOVEMENT_KEYS).toContain('KeyS');
    expect(MOVEMENT_KEYS).toContain('KeyD');
    expect(MOVEMENT_KEYS).toContain('ArrowUp');
    expect(MOVEMENT_KEYS).toContain('ArrowDown');
    expect(MOVEMENT_KEYS).toContain('ArrowLeft');
    expect(MOVEMENT_KEYS).toContain('ArrowRight');
  });

  it('has exactly 8 movement keys', () => {
    expect(MOVEMENT_KEYS).toHaveLength(8);
  });
});
