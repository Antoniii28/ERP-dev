import { sessionStore } from '../services/sessionStore';

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') ?? 'https://jafora-api.onrender.com/api/v1';

const REQUEST_TIMEOUT_MS = 15000;
// El plan gratuito de Render duerme la API tras ~15 min sin uso y tarda hasta ~1 min en despertar:
// el inicio de sesión y la comprobación de salud esperan más antes de rendirse.
const COLD_START_TIMEOUT_MS = 75000;
/** Servidor al que apunta esta compilación (sin ruta): se muestra al fallar la conexión para diagnosticar. */
export const API_HOST = API_URL.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

export type MobileUser = {
  id: string;
  username: string;
  email: string;
  firstName?: string;
  lastName?: string;
  companyId?: string;
  isActive: boolean;
  roles: Array<{ name: string; permissions: string[] }>;
};

type SessionResponse = {
  user: MobileUser;
  accessToken: string;
  refreshToken?: string;
};

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  message: string;
};

export type ApiErrorCode =
  | 'offline'
  | 'timeout'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'rate_limited'
  | 'server'
  | 'session_changed'
  | 'unknown';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly code: ApiErrorCode,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let accessToken: string | null = null;
let refreshInFlight: Promise<boolean> | null = null;
let sessionEpoch = 0;
let storageMutation: Promise<void> = Promise.resolve();
const assertEpoch = (epoch: number) => {
  if (epoch !== sessionEpoch)
    throw new ApiError('La sesión cambió. Repite la consulta.', 'session_changed');
};
const mutateStorage = (run: () => Promise<void>) => {
  const pending = storageMutation.catch(() => undefined).then(run);
  storageMutation = pending.catch(() => undefined);
  return pending;
};

const codeForStatus = (status: number): ApiErrorCode => {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'server';
  return 'unknown';
};

const fallbackMessage = (status: number) => {
  if (status === 401) return 'Tu sesión expiró. Inicia sesión nuevamente.';
  if (status === 403) return 'No tienes permisos para realizar esta acción.';
  if (status === 404) return 'No se encontró la información solicitada.';
  if (status === 429) return 'Hay demasiadas solicitudes. Intenta nuevamente más tarde.';
  if (status >= 500) return 'JAFORA no está disponible temporalmente. Intenta nuevamente.';
  return 'No fue posible completar la solicitud.';
};

const parse = async <T>(response: Response): Promise<ApiEnvelope<T>> => {
  const body = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!response.ok || !body?.success) {
    throw new ApiError(
      body?.message || fallbackMessage(response.status),
      codeForStatus(response.status),
      response.status,
    );
  }
  return body;
};

const fetchWithTimeout = async (url: string, init: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT_MS) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError(
        timeoutMs > REQUEST_TIMEOUT_MS
          ? 'JAFORA tardó demasiado en responder. Si el servidor estaba en reposo, intenta de nuevo en unos segundos.'
          : 'La solicitud tardó demasiado. Intenta nuevamente.',
        'timeout',
      );
    }
    // Error de red real (DNS, conexión rechazada, sin Internet): distinto de 401/403, que llegan como respuesta.
    throw new ApiError(`No hay conexión con JAFORA (${API_HOST}). Revisa tu conexión a Internet.`, 'offline');
  } finally {
    clearTimeout(timeout);
  }
};

const saveSession = async (session: SessionResponse, epoch = sessionEpoch) => {
  if (
    !session ||
    typeof session.accessToken !== 'string' ||
    !session.accessToken ||
    session.accessToken.length > 8192 ||
    !session.user ||
    typeof session.user.id !== 'string' ||
    !Array.isArray(session.user.roles) ||
    (session.refreshToken !== undefined &&
      (typeof session.refreshToken !== 'string' ||
        !session.refreshToken ||
        session.refreshToken.length > 8192))
  ) {
    throw new ApiError('Respuesta de sesión no válida. Inicia sesión nuevamente.', 'server', 502);
  }
  await mutateStorage(async () => {
    assertEpoch(epoch);
    await sessionStore.saveTokens(session.accessToken, session.refreshToken);
    assertEpoch(epoch);
    accessToken = session.accessToken;
  });
};

export const clearSession = async () => {
  sessionEpoch++;
  accessToken = null;
  refreshInFlight = null;
  await mutateStorage(() => sessionStore.clear());
};

const refreshAccessToken = async (): Promise<boolean> => {
  if (refreshInFlight) return refreshInFlight;
  const epoch = sessionEpoch;
  const pending = (async () => {
    const refreshToken = await sessionStore.getRefreshToken();
    assertEpoch(epoch);
    if (!refreshToken) {
      await clearSession();
      return false;
    }
    const response = await fetchWithTimeout(API_URL + '/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-JAFORA-Client': 'mobile' },
      body: JSON.stringify({ refreshToken }),
    });
    assertEpoch(epoch);
    if (!response.ok) {
      if ([400, 401, 403].includes(response.status)) {
        await clearSession();
        return false;
      }
      throw new ApiError(
        fallbackMessage(response.status),
        codeForStatus(response.status),
        response.status,
      );
    }
    const envelope = await parse<SessionResponse>(response);
    await saveSession(envelope.data, epoch);
    return true;
  })();
  refreshInFlight = pending;
  try {
    return await pending;
  } finally {
    if (refreshInFlight === pending) refreshInFlight = null;
  }
};

const authorizedRequest = async (path: string, init: RequestInit = {}, retry401 = true) => {
  const epoch = sessionEpoch;
  if (!accessToken) {
    const stored = await sessionStore.getAccessToken();
    assertEpoch(epoch);
    accessToken = stored;
  }
  if (!accessToken) throw new ApiError('Tu sesión no está disponible.', 'unauthorized', 401);

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetchWithTimeout(`${API_URL}${path}`, { ...init, headers });

  assertEpoch(epoch);
  if (response.status === 401 && retry401) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      assertEpoch(epoch);
      return authorizedRequest(path, init, false);
    }
    if (sessionEpoch !== epoch + 1) assertEpoch(epoch);
    throw new ApiError('Tu sesión expiró. Inicia sesión nuevamente.', 'unauthorized', 401);
  }

  return response;
};

export const login = async (email: string, password: string) => {
  const epoch = ++sessionEpoch;
  refreshInFlight = null;
  const response = await fetchWithTimeout(
    `${API_URL}/auth/login`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-JAFORA-Client': 'mobile' },
      body: JSON.stringify({ email, password }),
    },
    COLD_START_TIMEOUT_MS,
  );
  assertEpoch(epoch);
  const envelope = await parse<SessionResponse>(response);
  await saveSession(envelope.data, epoch);
  return envelope.data.user;
};

export const restoreSession = async () => {
  const epoch = sessionEpoch;
  const stored = await sessionStore.getAccessToken();
  assertEpoch(epoch);
  accessToken = stored;

  if (accessToken) {
    try {
      const me = await authorizedRequest('/auth/me');
      return (await parse<MobileUser>(me)).data;
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'unauthorized') throw error;
    }
  }

  const refreshed = await refreshAccessToken();
  if (!refreshed) return null;

  try {
    const me = await authorizedRequest('/auth/me', {}, false);
    return (await parse<MobileUser>(me)).data;
  } catch (error) {
    if (error instanceof ApiError && ['unauthorized', 'forbidden'].includes(error.code)) {
      await clearSession();
      return null;
    }
    throw error;
  }
};

export const logout = async () => {
  const epoch = sessionEpoch;
  let revoked = false;
  try {
    if (!accessToken) accessToken = await sessionStore.getAccessToken();
    if (!accessToken && (await sessionStore.getRefreshToken())) await refreshAccessToken();
    if (accessToken) {
      const response = await authorizedRequest('/auth/logout', { method: 'POST' });
      await parse(response);
      revoked = true;
    }
  } catch {
    // Local credentials are cleared even offline; report whether server revocation was confirmed.
  } finally {
    if (epoch === sessionEpoch) await clearSession();
  }
  return { revoked };
};

export const apiGet = async <T>(path: string): Promise<T> => {
  const epoch = sessionEpoch;
  const response = await authorizedRequest(path);
  try {
    const envelope = await parse<T>(response);
    assertEpoch(epoch);
    return envelope.data;
  } catch (error) {
    assertEpoch(epoch);
    throw error;
  }
};

export const getHealthStatus = async <T = unknown>() => {
  const response = await fetchWithTimeout(`${API_URL}/health`, {}, COLD_START_TIMEOUT_MS);
  return (await parse<T>(response)).data;
};

export const permissionsFor = (user: MobileUser) =>
  new Set(user.roles.flatMap((role) => role.permissions));

export const can = (user: MobileUser, permission: string) => {
  const permissions = permissionsFor(user);
  return permissions.has('*') || permissions.has(permission);
};

/** Escritura autenticada con la misma renovación de sesión que las consultas. */
export const apiPost = async <T>(path: string, body: unknown): Promise<T> => {
  const epoch = sessionEpoch;
  const response = await authorizedRequest(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  try {
    const envelope = await parse<T>(response);
    assertEpoch(epoch);
    return envelope.data;
  } catch (error) {
    assertEpoch(epoch);
    throw error;
  }
};

/** Clave de idempotencia para reintentos seguros (no es un secreto). */
export const operationKey = () =>
  'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 8);

/** Escritura autenticada genérica (PATCH, PUT, DELETE o cuerpo binario de una fotografía). */
export const apiSend = async <T>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: Blob | object,
  contentType = 'application/json',
): Promise<T> => {
  const epoch = sessionEpoch;
  const binary = typeof Blob !== 'undefined' && body instanceof Blob;
  const response = await authorizedRequest(path, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': contentType },
    ...(body === undefined ? {} : { body: binary ? (body as Blob) : JSON.stringify(body) }),
  });
  try {
    const envelope = await parse<T>(response);
    assertEpoch(epoch);
    return envelope.data;
  } catch (error) {
    assertEpoch(epoch);
    throw error;
  }
};

/** Las fotografías llegan como rutas firmadas relativas a la API; se convierten en URL absolutas. */
export const mediaUrl = (path?: string | null) =>
  !path ? null : path.startsWith('/api/') ? API_URL.replace(/\/api\/v1\/?$/, '') + path : path;

/**
 * Recorre todas las páginas de un listado paginado de la API ({ items, total }; máximo 100 por página).
 * Antes Vender y Calzado pedían solo la primera página: con más de 100 variantes faltaban modelos y tallas.
 * El tope de páginas evita bucles si la API cambiara su contrato (30 × 100 = 3000 registros).
 */
export const apiGetAll = async <T>(path: string, params: Record<string, string>, maxPages = 30) => {
  const items: T[] = [];
  let total = 0;
  for (let page = 1; page <= maxPages; page++) {
    const data = await apiGet<{ items: T[]; total: number }>(path + '?' + new URLSearchParams({ ...params, page: String(page), limit: '100' }).toString());
    items.push(...data.items);
    total = data.total;
    if (items.length >= total || !data.items.length) break;
  }
  return { items, total };
};
