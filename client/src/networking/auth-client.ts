import type {
  AccountInfo,
  AuthError,
  CharacterSummary,
} from './contracts';

const API_BASE_DEFAULT = 'http://localhost:5115';

export class AuthApiError extends Error {
  public readonly status: number;
  public readonly reason: string;

  constructor(status: number, reason: string) {
    super(`Auth API error ${status}: ${reason}`);
    this.status = status;
    this.reason = reason;
  }
}

export interface AuthClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export class AuthClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: AuthClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? API_BASE_DEFAULT).replace(/\/+$/, '');
    this.fetchImpl = options.fetchImpl ?? fetch.bind(globalThis);
  }

  public async register(
    email: string,
    password: string,
    displayName: string,
  ): Promise<AccountInfo> {
    return await this.post<AccountInfo>('/api/accounts/register', {
      email,
      password,
      displayName,
    });
  }

  public async login(email: string, password: string): Promise<AccountInfo> {
    return await this.post<AccountInfo>('/api/accounts/login', {
      email,
      password,
    });
  }

  public async logout(token: string): Promise<void> {
    const response = await this.fetchImpl(`${this.baseUrl}/api/accounts/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => ({ error: 'Logout failed' }))) as AuthError;
      throw new AuthApiError(response.status, body.error);
    }
  }

  public async listCharacters(token: string): Promise<CharacterSummary[]> {
    return await this.get<CharacterSummary[]>('/api/characters', token);
  }

  public async createCharacter(
    token: string,
    name: string,
  ): Promise<CharacterSummary> {
    return await this.post<CharacterSummary>(
      '/api/characters',
      { name },
      token,
    );
  }

  public async deleteCharacter(token: string, id: string): Promise<void> {
    const response = await this.fetchImpl(
      `${this.baseUrl}/api/characters/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    );

    if (!response.ok && response.status !== 404) {
      const body = (await response.json().catch(() => ({ error: 'Delete failed' }))) as AuthError;
      throw new AuthApiError(response.status, body.error);
    }
  }

  private async get<T>(path: string, token: string): Promise<T> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    return await this.handle<T>(response);
  }

  private async post<T>(path: string, body: unknown, token?: string): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    return await this.handle<T>(response);
  }

  private async handle<T>(response: Response): Promise<T> {
    if (!response.ok) {
      const body = (await response.json().catch(() => ({ error: response.statusText }))) as AuthError;
      throw new AuthApiError(response.status, body.error);
    }
    return (await response.json()) as T;
  }
}
