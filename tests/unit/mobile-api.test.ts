import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const credentials = vi.hoisted(() => ({ access: '', refresh: '' }));
vi.mock('../../apps/mobile/src/services/sessionStore', () => ({
  sessionStore: {
    getAccessToken: async () => credentials.access || null,
    getRefreshToken: async () => credentials.refresh || null,
    saveTokens: async (access: string, refresh?: string) => {
      credentials.access = access;
      credentials.refresh = refresh ?? '';
    },
    clear: async () => {
      credentials.access = '';
      credentials.refresh = '';
    },
  },
}));
let client: typeof import('../../apps/mobile/src/lib/api');
const user = {
  id: 'synthetic-user',
  username: 'synthetic',
  email: 'test@example.invalid',
  isActive: true,
  roles: [{ name: 'Stock', permissions: ['inventory.read'] }],
};
const reply = (status: number, data: unknown) =>
  new Response(JSON.stringify({ success: status < 400, data, message: 'Synthetic response' }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
beforeEach(async () => {
  vi.resetModules();
  credentials.access = 'old-access';
  credentials.refresh = 'old-refresh';
  client = await import('../../apps/mobile/src/lib/api');
});
afterEach(() => vi.unstubAllGlobals());
describe('Native API session behavior', () => {
  it('logs in with the mobile contract and saves the rotated token pair', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        reply(200, { user, accessToken: 'new-access', refreshToken: 'new-refresh' }),
      );
    vi.stubGlobal('fetch', fetcher);
    expect(await client.login('test@example.invalid', 'SyntheticPassword123')).toEqual(user);
    expect(credentials).toEqual({ access: 'new-access', refresh: 'new-refresh' });
    expect(fetcher.mock.calls[0]?.[1].headers['X-JAFORA-Client']).toBe('mobile');
  });
  it('coordinates concurrent requests through a single refresh', async () => {
    let refreshes = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit = {}) => {
        if (url.endsWith('/auth/refresh')) {
          refreshes++;
          await new Promise((resolve) => setTimeout(resolve, 10));
          return reply(200, { user, accessToken: 'new-access', refreshToken: 'new-refresh' });
        }
        return new Headers(init.headers).get('Authorization') === 'Bearer new-access'
          ? reply(200, { ok: true })
          : reply(401, null);
      }),
    );
    expect(await Promise.all([client.apiGet('/items'), client.apiGet('/items')])).toEqual([
      { ok: true },
      { ok: true },
    ]);
    expect(refreshes).toBe(1);
    expect(credentials.refresh).toBe('new-refresh');
  });
  it('refreshes an expired access token before revoking logout on the server', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit = {}) => {
        calls.push(url.split('/').pop()!);
        if (url.endsWith('/auth/refresh'))
          return reply(200, { user, accessToken: 'new-access', refreshToken: 'new-refresh' });
        return new Headers(init.headers).get('Authorization') === 'Bearer new-access'
          ? reply(200, null)
          : reply(401, null);
      }),
    );
    expect(await client.logout()).toEqual({ revoked: true });
    expect(calls).toEqual(['logout', 'refresh', 'logout']);
    expect(credentials).toEqual({ access: '', refresh: '' });
  });
  it('revokes a session restored from a refresh token alone', async () => {
    credentials.access = '';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/auth/refresh')
          ? reply(200, { user, accessToken: 'new-access', refreshToken: 'new-refresh' })
          : reply(200, null),
      ),
    );
    expect(await client.logout()).toEqual({ revoked: true });
    expect(credentials.refresh).toBe('');
  });
  it('preserves credentials on a transient refresh network error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/auth/refresh')) throw new TypeError('Synthetic offline');
        return reply(401, null);
      }),
    );
    await expect(client.apiGet('/items')).rejects.toMatchObject({ code: 'offline' });
    expect(credentials.refresh).toBe('old-refresh');
  });
  it('preserves credentials on a transient refresh server failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => reply(url.endsWith('/auth/refresh') ? 503 : 401, null)),
    );
    await expect(client.apiGet('/items')).rejects.toMatchObject({ code: 'server', status: 503 });
    expect(credentials.refresh).toBe('old-refresh');
  });
  it('clears credentials when the refresh token is rejected', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => reply(401, null)),
    );
    await expect(client.apiGet('/items')).rejects.toMatchObject({ code: 'unauthorized' });
    expect(credentials).toEqual({ access: '', refresh: '' });
  });
  it('reports local-only logout offline without claiming remote revocation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Synthetic offline');
      }),
    );
    expect(await client.logout()).toEqual({ revoked: false });
    expect(credentials).toEqual({ access: '', refresh: '' });
  });
  it('does not refresh on a forbidden operation', async () => {
    const fetcher = vi.fn(async () => reply(403, null));
    vi.stubGlobal('fetch', fetcher);
    await expect(client.apiGet('/restricted')).rejects.toMatchObject({ code: 'forbidden' });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(credentials.refresh).toBe('old-refresh');
  });
  it('rejects a malformed successful authentication response without replacing credentials', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => reply(200, { user, refreshToken: 'incomplete' })),
    );
    await expect(
      client.login('test@example.invalid', 'SyntheticPassword123'),
    ).rejects.toMatchObject({ code: 'server' });
    expect(credentials.access).toBe('old-access');
  });
});

it('preserves rotated credentials when restoring the profile fails offline', async () => {
  credentials.access = '';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/auth/refresh'))
        return reply(200, { user, accessToken: 'new-access', refreshToken: 'new-refresh' });
      throw new TypeError('Synthetic profile offline');
    }),
  );
  await expect(client.restoreSession()).rejects.toMatchObject({ code: 'offline' });
  expect(credentials).toEqual({ access: 'new-access', refresh: 'new-refresh' });
});

it('does not let an old refresh response overwrite a newer login', async () => {
  let completeRefresh!: (response: Response) => void;
  let refreshStarted!: (value: void) => void;
  const started = new Promise<void>((resolve) => {
    refreshStarted = resolve;
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/auth/refresh')) {
        refreshStarted();
        return new Promise<Response>((resolve) => {
          completeRefresh = resolve;
        });
      }
      if (url.endsWith('/auth/login'))
        return reply(200, {
          user: { ...user, id: 'new-user' },
          accessToken: 'account-b-access',
          refreshToken: 'account-b-refresh',
        });
      return reply(401, null);
    }),
  );
  const oldRequest = client.apiGet('/items').catch((error) => error);
  await started;
  await client.login('different@example.invalid', 'SyntheticPassword123');
  completeRefresh(
    reply(200, {
      user,
      accessToken: 'late-account-a-access',
      refreshToken: 'late-account-a-refresh',
    }),
  );
  expect(await oldRequest).toMatchObject({ code: 'session_changed' });
  expect(credentials).toEqual({ access: 'account-b-access', refresh: 'account-b-refresh' });
});
it('does not let a delayed logout clear a newer login', async () => {
  let finishLogout!: (response: Response) => void;
  let logoutStarted!: (value: void) => void;
  const started = new Promise<void>((resolve) => {
    logoutStarted = resolve;
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/auth/logout')) {
        logoutStarted();
        return new Promise<Response>((resolve) => {
          finishLogout = resolve;
        });
      }
      return reply(200, {
        user: { ...user, id: 'new-user' },
        accessToken: 'account-b-access',
        refreshToken: 'account-b-refresh',
      });
    }),
  );
  const oldLogout = client.logout();
  await started;
  await client.login('different@example.invalid', 'SyntheticPassword123');
  finishLogout(reply(200, null));
  expect(await oldLogout).toEqual({ revoked: false });
  expect(credentials).toEqual({ access: 'account-b-access', refresh: 'account-b-refresh' });
});

describe('Native login: connection vs. authentication errors', () => {
  it('without build variables the app targets the public HTTPS API (never a local address)', () => {
    expect(client.API_URL).toBe('https://jafora-api.onrender.com/api/v1');
    expect(client.API_HOST).toBe('jafora-api.onrender.com');
  });
  it('a network failure reports «no connection» naming the server it tried', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Network request failed'); }));
    await expect(client.login('test@example.invalid', 'SyntheticPassword123')).rejects.toMatchObject({
      code: 'offline',
      message: 'No hay conexión con JAFORA (jafora-api.onrender.com). Revisa tu conexión a Internet.',
    });
  });
  it('wrong credentials (401) report the API message, not a connection problem', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: false, data: null, message: 'Correo o contraseña incorrectos' }), { status: 401 })));
    await expect(client.login('test@example.invalid', 'WrongPassword123')).rejects.toMatchObject({
      code: 'unauthorized',
      status: 401,
      message: 'Correo o contraseña incorrectos',
    });
  });
});

describe('Native pagination (Vender y Calzado)', () => {
  it('loads every page beyond 100 variants without duplicates or omissions', async () => {
    const all = Array.from({ length: 250 }, (_, i) => ({ sku: 'SKU-' + i, quantity: i % 5 }));
    const pages: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const u = new URL(url);
      pages.push(u.searchParams.get('page')!);
      expect(u.searchParams.get('limit')).toBe('100');
      expect(u.searchParams.get('branchId')).toBe('b1');
      const page = Number(u.searchParams.get('page'));
      return reply(200, { items: all.slice((page - 1) * 100, page * 100), total: all.length, page, limit: 100 });
    }));
    const result = await client.apiGetAll<{ sku: string; quantity: number }>('/stock/balances', { companyId: 'c1', branchId: 'b1', q: '' });
    expect(pages).toEqual(['1', '2', '3']);
    expect(result.items).toHaveLength(250);
    expect(new Set(result.items.map((i) => i.sku)).size).toBe(250);
    expect(result.items.reduce((s, i) => s + i.quantity, 0)).toBe(all.reduce((s, i) => s + i.quantity, 0));
  });
  it('a single short page makes one request', async () => {
    const fetcher = vi.fn(async () => reply(200, { items: [{ sku: 'A' }], total: 1 }));
    vi.stubGlobal('fetch', fetcher);
    expect((await client.apiGetAll('/catalog/models', { companyId: 'c1' })).items).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
