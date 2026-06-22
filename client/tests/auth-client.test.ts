import { describe, expect, it, vi } from 'vitest';
import { AuthApiError, AuthClient } from '../src/networking/auth-client';

interface MockResponseInit {
  ok: boolean;
  status: number;
  body: unknown;
}

function makeResponse(init: MockResponseInit): Response {
  return {
    ok: init.ok,
    status: init.status,
    statusText: init.status.toString(),
    json: () => Promise.resolve(init.body),
  } as Response;
}

function makeFetcher(responses: MockResponseInit[]): typeof fetch & {
  calls: { url: string; init?: unknown }[];
} {
  let i = 0;
  const calls: { url: string; init?: unknown }[] = [];
  const fn = vi.fn(async (url: string | URL | Request, init?: unknown) => {
    calls.push({ url: url.toString(), init });
    const r = responses[i++];
    if (!r) {
      throw new Error('No more mocked responses.');
    }
    return makeResponse(r);
  });
  return Object.assign(fn as unknown as typeof fetch, { calls });
}

describe('AuthClient', () => {
  it('register posts to /api/accounts/register and returns the account', async () => {
    const fetcher = makeFetcher([
      { ok: true, status: 200, body: { accountId: 'a1', displayName: 'Hero', token: 'tkn', expiresAt: '2026-01-01T00:00:00Z' } },
    ]);
    const client = new AuthClient({ baseUrl: 'http://localhost:5115', fetchImpl: fetcher });

    const account = await client.register('test@example.com', 'p@ssw0rd!', 'Hero');

    expect(account.accountId).toBe('a1');
    expect(account.token).toBe('tkn');
    expect(fetcher.calls).toHaveLength(1);
    const call = fetcher.calls[0];
    expect(call.url).toBe('http://localhost:5115/api/accounts/register');
    const init = call.init as { method?: string; body?: string };
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      email: 'test@example.com',
      password: 'p@ssw0rd!',
      displayName: 'Hero',
    });
  });

  it('login sends the bearer token through Authorization on later calls', async () => {
    const fetcher = makeFetcher([
      { ok: true, status: 200, body: { accountId: 'a1', displayName: 'Hero', token: 'tkn', expiresAt: '2026-01-01T00:00:00Z' } },
      { ok: true, status: 200, body: [] },
    ]);
    const client = new AuthClient({ baseUrl: 'http://localhost:5115', fetchImpl: fetcher });

    const account = await client.login('test@example.com', 'p@ssw0rd!');
    const characters = await client.listCharacters(account.token);

    expect(characters).toEqual([]);
    const second = fetcher.calls[1];
    const headers = (second.init as { headers?: Record<string, string> })?.headers;
    expect(headers?.Authorization).toBe('Bearer tkn');
  });

  it('listCharacters decodes response array', async () => {
    const fetcher = makeFetcher([
      {
        ok: true,
        status: 200,
        body: [
          {
            id: 'c1',
            name: 'Arin',
            level: 3,
            health: 80,
            maxHealth: 100,
            experience: 120,
            lastSavedAt: '2026-01-01T00:00:00Z',
          },
        ],
      },
    ]);
    const client = new AuthClient({ baseUrl: 'http://localhost:5115', fetchImpl: fetcher });

    const characters = await client.listCharacters('tkn');

    expect(characters).toHaveLength(1);
    expect(characters[0].name).toBe('Arin');
  });

  it('createCharacter posts name and returns the new summary', async () => {
    const fetcher = makeFetcher([
      {
        ok: true,
        status: 201,
        body: {
          id: 'c2',
          name: 'Beta',
          level: 1,
          health: 100,
          maxHealth: 100,
          experience: 0,
          lastSavedAt: null,
        },
      },
    ]);
    const client = new AuthClient({ baseUrl: 'http://localhost:5115', fetchImpl: fetcher });

    const created = await client.createCharacter('tkn', 'Beta');

    expect(created.name).toBe('Beta');
    expect(fetcher.calls[0].url).toBe('http://localhost:5115/api/characters');
  });

  it('throws AuthApiError with the server reason on failure', async () => {
    const fetcher = makeFetcher([
      { ok: false, status: 409, body: { error: 'Character name is already taken.' } },
      { ok: false, status: 409, body: { error: 'Character name is already taken.' } },
    ]);
    const client = new AuthClient({ baseUrl: 'http://localhost:5115', fetchImpl: fetcher });

    await expect(client.createCharacter('tkn', 'Arin')).rejects.toBeInstanceOf(AuthApiError);

    try {
      await client.createCharacter('tkn', 'Arin');
    } catch (error) {
      expect((error as AuthApiError).reason).toBe('Character name is already taken.');
      expect((error as AuthApiError).status).toBe(409);
    }
  });

  it('logout uses DELETE-style POST without parsing body on 2xx', async () => {
    const fetcher = makeFetcher([
      { ok: true, status: 204, body: null },
    ]);
    const client = new AuthClient({ baseUrl: 'http://localhost:5115', fetchImpl: fetcher });

    await client.logout('tkn');

    const call = fetcher.calls[0];
    expect(call.url).toBe('http://localhost:5115/api/accounts/logout');
    const init = call.init as { method?: string; headers?: Record<string, string> };
    expect(init.method).toBe('POST');
    expect(init.headers?.Authorization).toBe('Bearer tkn');
  });

  it('deleteCharacter treats 404 as success', async () => {
    const fetcher = makeFetcher([
      { ok: false, status: 404, body: { error: 'Not found' } },
    ]);
    const client = new AuthClient({ baseUrl: 'http://localhost:5115', fetchImpl: fetcher });

    await expect(client.deleteCharacter('tkn', 'c1')).resolves.toBeUndefined();
  });
});
