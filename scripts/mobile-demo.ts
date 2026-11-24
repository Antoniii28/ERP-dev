import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
const root = resolve(import.meta.dirname, '..');
const session = JSON.parse(readFileSync(join(root, '.qa-android/demo/session.json'), 'utf8')) as {
  apiUrl: string;
};
const url = new URL(session.apiUrl);
if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1')
  throw new Error('La app de demostración requiere una API loopback aislada');
const response = await fetch(url.origin + '/api/v1/health/ready');
if (!response.ok) throw new Error('Inicia dev:demo antes de Metro');
const req = createRequire(join(root, 'apps/mobile/package.json'));
const p = req.resolve('expo/package.json');
const child = spawn(
  process.execPath,
  [join(dirname(p), 'bin/cli'), 'start', '--dev-client', '--localhost', '--port', '8081'],
  {
    cwd: join(root, 'apps/mobile'),
    stdio: 'inherit',
    windowsHide: true,
    env: { ...process.env, EXPO_PUBLIC_API_URL: session.apiUrl },
  },
);
child.on('exit', (code) => process.exit(code ?? 1));
child.on('error', (error) => {
  console.error(error.message);
  process.exit(1);
});
