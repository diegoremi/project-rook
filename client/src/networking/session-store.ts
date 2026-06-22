import type { AccountInfo } from './contracts';

const STORAGE_KEY = 'project-rook.session';

export interface StoredSession {
  account: AccountInfo;
}

export class SessionStore {
  public load(): StoredSession | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return null;
      }

      const parsed = JSON.parse(raw) as StoredSession;
      if (!parsed.account?.token || !parsed.account?.accountId) {
        return null;
      }

      return parsed;
    } catch {
      return null;
    }
  }

  public save(session: StoredSession): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  }

  public clear(): void {
    localStorage.removeItem(STORAGE_KEY);
  }
}
