import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { env } from '../config/index.js';
import { AuthenticationError } from '../middlewares/errorHandler.js';

type TokenType = 'access' | 'refresh';
export interface TokenPayload {
  sub: string;
  type: TokenType;
  exp: number;
  iat: number;
  jti: string;
  ver: number;
  /** Sesión (dispositivo) a la que pertenece el token; los tokens anteriores al 01/12 no lo tienen. */
  sid?: string;
  iss: string;
  aud: string;
}
const encode = (value: string) => Buffer.from(value).toString('base64url');
const sign = (input: string, secret: string) =>
  createHmac('sha256', secret).update(input).digest('base64url');
export const hashPassword = (password: string): string => {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
};
export const verifyPassword = (password: string, stored: string): boolean => {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash || !/^[a-f0-9]{128}$/.test(hash)) return false;
  return timingSafeEqual(Buffer.from(hash, 'hex'), scryptSync(password, salt, 64));
};
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const createToken = (sub: string, type: TokenType, version = 0, sid?: string): string => {
  const ttl = type === 'access' ? 900 : 604800;
  const now = Math.floor(Date.now() / 1000);
  const header = encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = encode(
    JSON.stringify({
      sub,
      type,
      exp: now + ttl,
      iat: now,
      jti: randomBytes(24).toString('base64url'),
      ver: version,
      ...(sid ? { sid } : {}),
      iss: 'jafora-api',
      aud: 'jafora-clients',
    }),
  );
  const unsigned = header + '.' + payload;
  return (
    unsigned + '.' + sign(unsigned, type === 'access' ? env.JWT_SECRET : env.JWT_REFRESH_SECRET)
  );
};
export const verifyToken = (token: string, expectedType: TokenType): TokenPayload => {
  if (token.length > 8192) throw new AuthenticationError('Token inválido');
  const parts = token.split('.');
  if (parts.length !== 3) throw new AuthenticationError('Token inválido');
  const [header, payload, signature] = parts as [string, string, string];
  const expected = sign(
    header + '.' + payload,
    expectedType === 'access' ? env.JWT_SECRET : env.JWT_REFRESH_SECRET,
  );
  const a = Buffer.from(signature),
    b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    throw new AuthenticationError('Token inválido');
  try {
    const h = JSON.parse(Buffer.from(header, 'base64url').toString());
    const p = JSON.parse(Buffer.from(payload, 'base64url').toString()) as TokenPayload;
    const now = Math.floor(Date.now() / 1000);
    if (
      h.alg !== 'HS256' ||
      h.typ !== 'JWT' ||
      p.type !== expectedType ||
      !Number.isSafeInteger(p.exp) ||
      p.exp <= now ||
      typeof p.sub !== 'string' ||
      !p.sub ||
      !Number.isSafeInteger(p.iat) ||
      p.iat > now + 30 ||
      p.exp <= p.iat ||
      p.exp - p.iat > (expectedType === 'access' ? 900 : 604800) ||
      typeof p.jti !== 'string' ||
      p.jti.length < 20 ||
      !Number.isSafeInteger(p.ver) ||
      p.ver < 0 ||
      (p.sid !== undefined && (typeof p.sid !== 'string' || !/^[a-f0-9]{24}$/.test(p.sid))) ||
      p.iss !== 'jafora-api' ||
      p.aud !== 'jafora-clients'
    )
      throw new AuthenticationError('Token expirado o inválido');
    return p;
  } catch {
    throw new AuthenticationError('Token inválido');
  }
};
