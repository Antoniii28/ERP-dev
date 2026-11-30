// Entorno QA AISLADO y VACÍO, que reproduce el arranque de producción: base local nueva, sin datos,
// y el dueño se crea con POST /auth/bootstrap (igual que en Render). Todo lo demás se hace por la interfaz.
// Nunca lee una URI existente ni toca Atlas. Correo desactivado (NODE_ENV=test: no se contacta a Resend).
// Uso: npx tsx scripts/qa-server.ts [--reset]     Parar: crear .qa-android/qa/stop.request
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { createServer as tcpServer } from 'node:net';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createServer } from 'vite';

const host = '127.0.0.1';
const isFree = (port: number) =>
  new Promise<boolean>((accept, reject) => {
    const probe = tcpServer();
    probe.once('error', (e: NodeJS.ErrnoException) => (e.code === 'EADDRINUSE' ? accept(false) : reject(e)));
    probe.listen(port, host, () => probe.close(() => accept(true)));
  });
const choosePort = async (first: number) => {
  for (let port = first; port < first + 10; port++) if (await isFree(port)) return port;
  throw new Error('No hay puertos locales libres para QA');
};

const output = resolve('.qa-android/qa');
const dataDir = resolve(output, 'data');
if (process.argv.includes('--reset') && existsSync(dataDir)) {
  if (!dataDir.endsWith(['.qa-android', 'qa', 'data'].join(sep))) throw new Error('Ruta de QA inesperada');
  rmSync(dataDir, { recursive: true, force: true });
}
const dbPath = resolve(dataDir, 'db');
mkdirSync(dbPath, { recursive: true });
const portFile = resolve(dataDir, 'mongo-port.json');
const mongoPort = existsSync(portFile) ? (JSON.parse(readFileSync(portFile, 'utf8')) as { port: number }).port : await choosePort(27917);
writeFileSync(portFile, JSON.stringify({ port: mongoPort }));
const apiPort = await choosePort(4100);
const webPort = await choosePort(5273);
const webUrl = `http://${host}:${webPort}`;
const apiUrl = `http://${host}:${apiPort}/api/v1`;
// Token de arranque: aleatorio y solo local (session.json está fuera de git).
const tokenFile = resolve(dataDir, 'bootstrap-token.txt');
const bootstrapToken = existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8') : randomBytes(24).toString('base64url');
writeFileSync(tokenFile, bootstrapToken);
const secretsFile = resolve(dataDir, 'jwt.json');
const secrets = existsSync(secretsFile)
  ? (JSON.parse(readFileSync(secretsFile, 'utf8')) as { a: string; r: string })
  : { a: randomBytes(48).toString('base64url'), r: randomBytes(48).toString('base64url') };
writeFileSync(secretsFile, JSON.stringify(secrets));

process.env.NODE_ENV = 'test';
process.env.PORT = String(apiPort);
process.env.JWT_SECRET = secrets.a;
process.env.JWT_REFRESH_SECRET = secrets.r;
process.env.CORS_ORIGINS = webUrl;
process.env.WEB_URL = webUrl;
process.env.VITE_API_URL = apiUrl;
process.env.RESEND_API_KEY = '';
process.env.BOOTSTRAP_TOKEN = bootstrapToken;
process.env.MEDIA_STORAGE = 'mongodb'; // como en Render
const db = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 60000, dbPath, port: mongoPort, storageEngine: 'wiredTiger' }] });
process.env.MONGODB_URI = db.getUri('jafora_qa_zapateria');
const { app } = await import('../apps/api/src/app.js');
await mongoose.connect(process.env.MONGODB_URI);
await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
const server = await new Promise<ReturnType<typeof app.listen>>((ok, ko) => {
  const s = app.listen(apiPort, host, () => ok(s));
  s.once('error', ko);
});
const web = await createServer({ root: resolve('apps/web'), configFile: resolve('apps/web/vite.config.ts'), server: { port: webPort, host, strictPort: true } });
await web.listen();
writeFileSync(
  resolve(output, 'session.json'),
  JSON.stringify({ purpose: 'QA aislado y vacío — solo local, no versionar', webUrl, apiUrl, bootstrapTokenFile: tokenFile, dataDir, startedAt: new Date().toISOString() }, null, 2),
);
console.warn('QA READY: ' + webUrl + ' | API ' + apiUrl + ' | base aislada en ' + dataDir);
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await web.close();
  server.close();
  await mongoose.disconnect();
  await db.stop({ doCleanup: false, force: false });
  process.exit(0);
};
const stopRequest = resolve(output, 'stop.request');
if (existsSync(stopRequest)) rmSync(stopRequest);
setInterval(() => {
  if (existsSync(stopRequest)) {
    rmSync(stopRequest);
    void stop();
  }
}, 1500).unref();
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
