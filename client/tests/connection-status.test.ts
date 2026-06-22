import { describe, it, expect } from 'vitest';
import {
  getConnectionStatusLabel,
  isValidConnectionState,
  type ConnectionState,
} from '../src/ui/connection-status';

describe('getConnectionStatusLabel', () => {
  it('returns a label and css class for Connecting', () => {
    expect(getConnectionStatusLabel('Connecting')).toEqual({
      text: 'Connecting',
      cssClass: 'status--connecting',
    });
  });

  it('returns a label and css class for Connected', () => {
    expect(getConnectionStatusLabel('Connected')).toEqual({
      text: 'Connected',
      cssClass: 'status--connected',
    });
  });

  it('returns a label and css class for Reconnecting', () => {
    expect(getConnectionStatusLabel('Reconnecting')).toEqual({
      text: 'Reconnecting',
      cssClass: 'status--reconnecting',
    });
  });

  it('returns a label and css class for Disconnected', () => {
    expect(getConnectionStatusLabel('Disconnected')).toEqual({
      text: 'Disconnected',
      cssClass: 'status--disconnected',
    });
  });

  it('covers all defined ConnectionState values', () => {
    const states: ConnectionState[] = ['Connecting', 'Connected', 'Reconnecting', 'Disconnected'];
    for (const state of states) {
      const label = getConnectionStatusLabel(state);
      expect(label.text).toBe(state);
      expect(label.cssClass).toMatch(/^status--/);
    }
  });
});

describe('isValidConnectionState', () => {
  it('accepts the four valid states', () => {
    expect(isValidConnectionState('Connecting')).toBe(true);
    expect(isValidConnectionState('Connected')).toBe(true);
    expect(isValidConnectionState('Reconnecting')).toBe(true);
    expect(isValidConnectionState('Disconnected')).toBe(true);
  });

  it('rejects arbitrary strings', () => {
    expect(isValidConnectionState('connecting')).toBe(false);
    expect(isValidConnectionState('')).toBe(false);
    expect(isValidConnectionState('Idle')).toBe(false);
  });
});
