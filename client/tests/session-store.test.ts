import { describe, expect, it, beforeEach } from 'vitest';
import { SessionStore } from '../src/networking/session-store';
import type { AccountInfo } from '../src/networking/contracts';

const sampleAccount: AccountInfo = {
  accountId: 'a1',
  displayName: 'Hero',
  token: 'tkn',
  expiresAt: '2026-01-01T00:00:00Z',
};

describe('SessionStore', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns null when no session is stored', () => {
    const store = new SessionStore();
    expect(store.load()).toBeNull();
  });

  it('round-trips a session through save and load', () => {
    const store = new SessionStore();
    store.save({ account: sampleAccount });

    const loaded = store.load();
    expect(loaded?.account.token).toBe('tkn');
    expect(loaded?.account.displayName).toBe('Hero');
  });

  it('returns null when the stored JSON is malformed', () => {
    localStorage.setItem('project-rook.session', '{not valid json');
    const store = new SessionStore();
    expect(store.load()).toBeNull();
  });

  it('returns null when the stored session is missing required fields', () => {
    localStorage.setItem('project-rook.session', JSON.stringify({ account: {} }));
    const store = new SessionStore();
    expect(store.load()).toBeNull();
  });

  it('clears the stored session', () => {
    const store = new SessionStore();
    store.save({ account: sampleAccount });
    store.clear();
    expect(store.load()).toBeNull();
  });
});
