import dotenv from 'dotenv';
import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { envSchema } from '@erp/validation';

const rootEnvPath = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../.env');

dotenv.config({ path: rootEnvPath });

const rawEnv = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  PORT: process.env.PORT ?? '4000',
  MONGODB_URI: process.env.MONGODB_URI,
  JWT_SECRET:
    process.env.JWT_SECRET ||
    (process.env.NODE_ENV !== 'production' ? randomBytes(48).toString('base64url') : undefined),
  JWT_REFRESH_SECRET:
    process.env.JWT_REFRESH_SECRET ||
    (process.env.NODE_ENV !== 'production' ? randomBytes(48).toString('base64url') : undefined),
  CORS_ORIGINS: process.env.CORS_ORIGINS ?? 'http://localhost:5173',
  BOOTSTRAP_TOKEN: process.env.BOOTSTRAP_TOKEN || undefined,
  RESEND_API_KEY: process.env.RESEND_API_KEY || undefined,
  EMAIL_FROM: process.env.EMAIL_FROM ?? 'JAFORA ERP <onboarding@resend.dev>',
  WEB_URL: process.env.WEB_URL ?? 'http://localhost:5173',
};

if (rawEnv.NODE_ENV === 'production') {
  if (
    rawEnv.JWT_SECRET === rawEnv.JWT_REFRESH_SECRET ||
    rawEnv.JWT_SECRET?.startsWith('development-') ||
    rawEnv.JWT_REFRESH_SECRET?.startsWith('development-')
  )
    throw new Error('Production requires distinct private JWT secrets');
  const missing = ['MONGODB_URI', 'JWT_SECRET', 'JWT_REFRESH_SECRET'].filter(
    (key) => !process.env[key],
  );
  if (missing.length)
    throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
}

const parsedEnv = envSchema.safeParse(rawEnv);

if (!parsedEnv.success) {
  console.error('Invalid environment configuration:', parsedEnv.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration');
}

export const env = parsedEnv.data;
