import { beforeEach, describe, expect, it, vi } from 'vitest';
const values = vi.hoisted(() => new Map<string, string>());
vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async (key: string) => values.get(key) ?? null),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    values.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    values.delete(key);
  }),
}));
import { sessionStore } from '../../apps/mobile/src/services/sessionStore';
import * as SecureStore from 'expo-secure-store';
beforeEach(() => {
  values.clear();
  vi.clearAllMocks();
});
describe('Encrypted native session storage contract', () => {
  it('reads legacy token keys without deleting them before a replacement is saved', async () => {
    values.set('jafora.access', 'legacy-access');
    values.set('jafora.refresh', 'legacy-refresh');
    expect(await sessionStore.getAccessToken()).toBe('legacy-access');
    expect(await sessionStore.getRefreshToken()).toBe('legacy-refresh');
    expect(values.size).toBe(2);
  });
  it('stores one encrypted pair and removes legacy keys after a successful write', async () => {
    values.set('jafora.access', 'legacy-access');
    values.set('jafora.refresh', 'legacy-refresh');
    await sessionStore.saveTokens('new-access', 'new-refresh');
    expect(values.size).toBe(1);
    expect(JSON.parse(values.get('jafora.session.v2')!)).toEqual({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
    });
    expect(await sessionStore.getRefreshToken()).toBe('new-refresh');
  });
  it('does not retain another session refresh token when the response omits it', async () => {
    values.set('jafora.refresh', 'old-user-refresh');
    await sessionStore.saveTokens('different-user-access');
    expect(await sessionStore.getAccessToken()).toBe('different-user-access');
    expect(await sessionStore.getRefreshToken()).toBeNull();
  });
  it('does not resurrect legacy credentials after a malformed current record', async () => {
    values.set('jafora.session.v2', '{invalid');
    values.set('jafora.refresh', 'old-refresh');
    expect(await sessionStore.getAccessToken()).toBeNull();
    expect(await sessionStore.getRefreshToken()).toBeNull();
  });
  it('preserves the previous pair if encrypted persistence fails', async () => {
    await sessionStore.saveTokens('previous-access', 'previous-refresh');
    vi.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(
      new Error('Synthetic storage failure'),
    );
    await expect(sessionStore.saveTokens('new-access', 'new-refresh')).rejects.toThrow(
      'Synthetic storage failure',
    );
    expect(await sessionStore.getAccessToken()).toBe('previous-access');
    expect(await sessionStore.getRefreshToken()).toBe('previous-refresh');
  });
  it('clears both current and legacy records', async () => {
    values.set('jafora.access', 'legacy-access');
    values.set('jafora.refresh', 'legacy-refresh');
    values.set('jafora.session.v2', '{}');
    await sessionStore.clear();
    expect(values.size).toBe(0);
  });
});
