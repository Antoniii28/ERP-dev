import * as SecureStore from 'expo-secure-store';
const SESSION_KEY = 'jafora.session.v2';
const ACCESS_TOKEN_KEY = 'jafora.access';
const REFRESH_TOKEN_KEY = 'jafora.refresh';
type Tokens = { accessToken: string; refreshToken?: string };
const read = async (): Promise<Tokens | null> => {
  const stored = await SecureStore.getItemAsync(SESSION_KEY);
  if (stored !== null) {
    try {
      const value: unknown = JSON.parse(stored);
      if (
        !value ||
        typeof value !== 'object' ||
        !('accessToken' in value) ||
        typeof value.accessToken !== 'string'
      )
        return null;
      const refreshToken =
        'refreshToken' in value && typeof value.refreshToken === 'string'
          ? value.refreshToken
          : undefined;
      return { accessToken: value.accessToken, refreshToken };
    } catch {
      return null;
    }
  }
  const [accessToken, refreshToken] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
  ]);
  return accessToken
    ? { accessToken, refreshToken: refreshToken ?? undefined }
    : refreshToken
      ? { accessToken: '', refreshToken }
      : null;
};
export const sessionStore = {
  getAccessToken: async () => (await read())?.accessToken || null,
  getRefreshToken: async () => (await read())?.refreshToken || null,
  async saveTokens(accessToken: string, refreshToken?: string) {
    // One encrypted entry prevents a new access token from being paired with an old refresh token.
    await SecureStore.setItemAsync(
      SESSION_KEY,
      JSON.stringify({ accessToken, ...(refreshToken ? { refreshToken } : {}) }),
    );
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    ]);
  },
  async clear() {
    await Promise.all([
      SecureStore.deleteItemAsync(SESSION_KEY),
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    ]);
  },
};
