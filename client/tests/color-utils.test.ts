import { describe, it, expect } from 'vitest';
import { hexStringToNumber } from '../src/rendering/color-utils';

describe('hexStringToNumber', () => {
  it('converts a 6-digit hex string with # prefix', () => {
    expect(hexStringToNumber('#eac54f')).toBe(0xeac54f);
  });

  it('converts a 6-digit hex string without # prefix', () => {
    expect(hexStringToNumber('eac54f')).toBe(0xeac54f);
  });

  it('converts black', () => {
    expect(hexStringToNumber('#000000')).toBe(0x000000);
  });

  it('converts white', () => {
    expect(hexStringToNumber('#ffffff')).toBe(0xffffff);
  });

  it('handles uppercase hex', () => {
    expect(hexStringToNumber('#EA C54F'.replace(' ', ''))).toBe(0xeac54f);
  });

  it('handles mixed case hex', () => {
    expect(hexStringToNumber('#AbCdEf')).toBe(0xabcdef);
  });
});
