import { describe, it, expect } from 'vitest';
import { resolveChatInputKey } from '../src/input/chat-input';

describe('resolveChatInputKey', () => {
  it('returns send when Enter is pressed with text', () => {
    expect(resolveChatInputKey('Enter', true)).toBe('send');
  });

  it('returns none when Enter is pressed without text', () => {
    expect(resolveChatInputKey('Enter', false)).toBe('none');
  });

  it('returns cancel when Escape is pressed', () => {
    expect(resolveChatInputKey('Escape', true)).toBe('cancel');
  });

  it('returns cancel when Escape is pressed without text', () => {
    expect(resolveChatInputKey('Escape', false)).toBe('cancel');
  });

  it('returns none for any other key', () => {
    expect(resolveChatInputKey('a', true)).toBe('none');
    expect(resolveChatInputKey('a', false)).toBe('none');
    expect(resolveChatInputKey('Backspace', true)).toBe('none');
    expect(resolveChatInputKey('Tab', false)).toBe('none');
  });
});
