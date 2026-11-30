import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

let db: MongoMemoryReplSet;
let app: typeof import('../../apps/api/src/app.js').app;
let Company: typeof import('../../apps/api/src/models/Company.js').CompanyModel;
let Role: typeof import('../../apps/api/src/models/Role.js').RoleModel;
let User: typeof import('../../apps/api/src/models/User.js').UserModel;
let Product: typeof import('../../apps/api/src/models/Product.js').ProductModel;
let Variant: typeof import('../../apps/api/src/models/ProductVariant.js').ProductVariantModel;
let Branch: typeof import('../../apps/api/src/models/Branch.js').BranchModel;
let security: typeof import('../../apps/api/src/utils/security.js');
let media: typeof import('../../apps/api/src/services/mediaService.js');
const mediaDir = mkdtempSync(join(tmpdir(), 'jafora-media-test-'));
const headers = (token: string) => ({ Authorization: 'Bearer ' + token });

// PNG sintético válido (RGB) generado en memoria.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Buffer) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
const png = (w = 120, h = 90, rgb: [number, number, number] = [30, 120, 200]) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgb, y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};
const companyFiles = (companyId: string) => {
  try {
    return readdirSync(join(mediaDir, companyId.toLowerCase()));
  } catch {
    return [];
  }
};

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 60000 }] });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = db.getUri();
  process.env.MEDIA_DIR = mediaDir;
  ({ app } = await import('../../apps/api/src/app.js'));
  ({ CompanyModel: Company } = await import('../../apps/api/src/models/Company.js'));
  ({ RoleModel: Role } = await import('../../apps/api/src/models/Role.js'));
  ({ UserModel: User } = await import('../../apps/api/src/models/User.js'));
  ({ ProductModel: Product } = await import('../../apps/api/src/models/Product.js'));
  ({ ProductVariantModel: Variant } = await import('../../apps/api/src/models/ProductVariant.js'));
  ({ BranchModel: Branch } = await import('../../apps/api/src/models/Branch.js'));
  security = await import('../../apps/api/src/utils/security.js');
  media = await import('../../apps/api/src/services/mediaService.js');
  await mongoose.connect(db.getUri());
}, 120000);
afterEach(async () => {
  if (mongoose.connection.db) await mongoose.connection.db.dropDatabase();
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
  rmSync(mediaDir, { recursive: true, force: true });
});

let seq = 0;
async function tenant(permissions = ['products.read', 'products.create', 'products.update', 'inventory.read']) {
  const n = ++seq;
  const company = await Company.create({ name: 'Zapatería sintética ' + n });
  const role = await Role.create({ name: 'Rol ' + n, companyId: company._id, permissions });
  const user = await User.create({
    username: 'img' + n,
    email: 'img' + n + '@example.invalid',
    passwordHash: security.hashPassword('SyntheticPassword123'),
    companyId: company._id,
    roleIds: [role._id],
  });
  return { company, companyId: String(company._id), token: security.createToken(String(user._id), 'access') };
}
type Tenant = Awaited<ReturnType<typeof tenant>>;
async function shoe(a: Tenant) {
  const res = await request(app)
    .post('/api/v1/catalog/models')
    .set(headers(a.token))
    .send({ companyId: a.companyId, sku: 'FOTO-' + seq, name: 'Tenis sintético', brand: 'Genérica', model: 'Uno', category: 'Tenis casuales' });
  expect(res.status).toBe(201);
  return res.body.data as { _id: string };
}
const upload = (a: Tenant, modelId: string, body: Buffer, type = 'image/png', qs = '') =>
  request(app)
    .post(`/api/v1/catalog/models/${modelId}/images${qs}`)
    .set(headers(a.token))
    .set('Content-Type', type)
    .send(body);
const fetchMedia = (url: string) => request(app).get(url);

describe('fotografías de calzado', () => {
  it('sube una imagen válida, la marca como principal y la entrega por URL firmada', async () => {
    const a = await tenant();
    const m = await shoe(a);
    const res = await upload(a, m._id, png());
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ isPrimary: true, width: 120, height: 90, color: null });
    expect(res.body.data.url).toMatch(/^\/api\/v1\/media\/[a-f0-9]{24}\/[a-f0-9]{32}\.png\?exp=\d+&sig=/);
    const served = await fetchMedia(res.body.data.url);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(companyFiles(a.companyId)).toHaveLength(1);
    // Persistencia: un listado posterior (p. ej. tras reiniciar el servidor) genera URL nuevas válidas.
    const list = await request(app).get(`/api/v1/catalog/models/${m._id}/images`).set(headers(a.token));
    expect(list.body.data).toHaveLength(1);
    expect((await fetchMedia(list.body.data[0].url)).status).toBe(200);
    const models = await request(app).get('/api/v1/catalog/models').query({ companyId: a.companyId }).set(headers(a.token));
    expect(models.body.data.items[0].coverUrl).toMatch(/^\/api\/v1\/media\//);
    expect(models.body.data.items[0].images).toHaveLength(1);
  });

  it('rechaza contenido que no es imagen aunque declare un tipo o extensión de imagen', async () => {
    const a = await tenant();
    const m = await shoe(a);
    const fake = Buffer.from('<?php echo "no soy una imagen"; ?>'.padEnd(200, ' '));
    for (const type of ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream']) {
      const res = await upload(a, m._id, fake, type);
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/no es una imagen/i);
    }
    const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(100)]);
    expect((await upload(a, m._id, gif, 'image/gif')).status).toBe(400);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'.padEnd(100, ' '));
    expect((await upload(a, m._id, svg, 'image/svg+xml')).status).toBe(400);
    expect((await upload(a, m._id, png(20, 20))).body.message).toMatch(/demasiado pequeña/);
    expect(companyFiles(a.companyId)).toHaveLength(0);
  });

  it('rechaza archivos de más de 5 MB con 413', async () => {
    const a = await tenant();
    const m = await shoe(a);
    const big = Buffer.concat([png(), Buffer.alloc(5 * 1024 * 1024 + 10)]);
    const res = await upload(a, m._id, big);
    expect(res.status).toBe(413);
    expect(res.body.message).toMatch(/5 MB/);
  });

  it('aplica permisos: consulta ve fotografías pero no sube, reemplaza ni elimina', async () => {
    const a = await tenant();
    const m = await shoe(a);
    const photo = (await upload(a, m._id, png())).body.data;
    const viewerRole = await Role.create({ name: 'Consulta', companyId: a.company._id, permissions: ['products.read'] });
    const viewer = await User.create({
      username: 'consulta-img',
      email: 'consulta-img@example.invalid',
      passwordHash: security.hashPassword('SyntheticPassword123'),
      companyId: a.company._id,
      roleIds: [viewerRole._id],
    });
    const t = security.createToken(String(viewer._id), 'access');
    expect((await request(app).get(`/api/v1/catalog/models/${m._id}/images`).set(headers(t))).status).toBe(200);
    expect((await upload({ ...a, token: t }, m._id, png())).status).toBe(403);
    expect((await request(app).delete(`/api/v1/catalog/images/${photo._id}`).set(headers(t))).status).toBe(403);
    expect((await request(app).put(`/api/v1/catalog/images/${photo._id}`).set(headers(t)).set('Content-Type', 'image/png').send(png())).status).toBe(403);
    expect((await request(app).get(`/api/v1/catalog/models/${m._id}/images`)).status).toBe(401);
  });

  it('aísla empresas: otra empresa no lista, modifica ni descarga con firma alterada', async () => {
    const a = await tenant();
    const b = await tenant();
    const m = await shoe(a);
    const photo = (await upload(a, m._id, png())).body.data;
    expect((await request(app).get(`/api/v1/catalog/models/${m._id}/images`).set(headers(b.token))).status).toBe(404);
    expect((await upload(b, m._id, png())).status).toBe(404);
    expect((await request(app).delete(`/api/v1/catalog/images/${photo._id}`).set(headers(b.token))).status).toBe(404);
    expect((await request(app).patch(`/api/v1/catalog/images/${photo._id}`).set(headers(b.token)).send({ isPrimary: true })).status).toBe(404);
    const url = new URL('http://x' + photo.url);
    const file = url.pathname.split('/').pop()!;
    // Misma firma con otra empresa en la ruta, firma manipulada, caducada y recorrido de rutas.
    expect((await fetchMedia(`/api/v1/media/${b.companyId}/${file}${url.search}`)).status).toBe(404);
    expect((await fetchMedia(photo.url.replace(/sig=[^&]+/, 'sig=AAAA'))).status).toBe(404);
    expect((await fetchMedia(photo.url.replace(/exp=\d+/, 'exp=1000'))).status).toBe(404);
    expect((await fetchMedia(`/api/v1/media/${a.companyId}/..%2F..%2Fpackage.json?exp=9999999999&sig=x`)).status).toBe(404);
    expect(companyFiles(b.companyId)).toHaveLength(0);
  });

  it('reemplaza conservando principal y color, y elimina el archivo anterior', async () => {
    const a = await tenant();
    const m = await shoe(a);
    const photo = (await upload(a, m._id, png(), 'image/png', '?color=Negro')).body.data;
    const before = companyFiles(a.companyId);
    const res = await request(app).put(`/api/v1/catalog/images/${photo._id}`).set(headers(a.token)).set('Content-Type', 'image/png').send(png(200, 150, [200, 30, 30]));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ _id: photo._id, isPrimary: true, color: 'Negro', colorKey: 'NEGRO', width: 200 });
    const after = companyFiles(a.companyId);
    expect(after).toHaveLength(1);
    expect(after[0]).not.toBe(before[0]);
  });

  it('eliminar una fotografía no borra el modelo ni sus variantes y promueve la siguiente a principal', async () => {
    const a = await tenant();
    const m = await shoe(a);
    await request(app)
      .post('/api/v1/catalog/variants')
      .set(headers(a.token))
      .send({ companyId: a.companyId, productId: m._id, sku: 'FOTO-25-NEG', sizeSystem: 'MX', size: '25', color: 'Negro', price: 899, cost: 400, minStock: 1 })
      .expect(201);
    const first = (await upload(a, m._id, png())).body.data;
    const second = (await upload(a, m._id, png(100, 100, [10, 10, 10]))).body.data;
    expect(second.isPrimary).toBe(false);
    const thumb = await request(app).post(`/api/v1/catalog/images/${second._id}/thumbnail`).set(headers(a.token)).set('Content-Type', 'image/png').send(png(80, 80));
    expect(thumb.status).toBe(200);
    expect(thumb.body.data.thumbUrl).toMatch(/-t\.png\?/);
    expect(companyFiles(a.companyId)).toHaveLength(3);
    expect((await request(app).delete(`/api/v1/catalog/images/${first._id}`).set(headers(a.token))).status).toBe(200);
    const list = (await request(app).get(`/api/v1/catalog/models/${m._id}/images`).set(headers(a.token))).body.data;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ _id: second._id, isPrimary: true });
    expect(await Product.countDocuments({ _id: m._id })).toBe(1);
    expect(await Variant.countDocuments({ productId: m._id })).toBe(1);
    expect(companyFiles(a.companyId)).toHaveLength(2);
    await request(app).delete(`/api/v1/catalog/images/${second._id}`).set(headers(a.token)).expect(200);
    expect(companyFiles(a.companyId)).toHaveLength(0);
  });

  it('usa la fotografía del color en existencias y la principal para colores sin foto', async () => {
    const a = await tenant();
    const branch = await Branch.create({ companyId: a.company._id, name: 'Centro', code: 'CEN' });
    const m = await shoe(a);
    for (const color of ['Negro', 'Café'])
      await request(app)
        .post('/api/v1/catalog/variants')
        .set(headers(a.token))
        .send({ companyId: a.companyId, productId: m._id, sku: 'FOTO-25-' + color.toUpperCase(), sizeSystem: 'MX', size: '25', color, price: 899, cost: 400, minStock: 1 })
        .expect(201);
    const main = (await upload(a, m._id, png())).body.data;
    const brown = (await upload(a, m._id, png(), 'image/png', '?color=' + encodeURIComponent('café'))).body.data;
    expect(brown.colorKey).toBe('CAFÉ');
    const rows = (await request(app).get('/api/v1/stock/balances').query({ companyId: a.companyId, branchId: String(branch._id) }).set(headers(a.token))).body.data.items as Array<{ color: string; imageUrl: string }>;
    const path = (u: string) => u.split('?')[0];
    expect(path(rows.find((r) => r.color === 'Café')!.imageUrl)).toBe(path(brown.thumbUrl));
    expect(path(rows.find((r) => r.color === 'Negro')!.imageUrl)).toBe(path(main.thumbUrl));
  });

  it('para un color sin foto usa una foto general; si solo hay de otro color, lo indica', async () => {
    const a = await tenant();
    const branch = await Branch.create({ companyId: a.company._id, name: 'Centro', code: 'CEN' });
    const m = await shoe(a);
    for (const color of ['Negro', 'Blanco'])
      await request(app)
        .post('/api/v1/catalog/variants')
        .set(headers(a.token))
        .send({ companyId: a.companyId, productId: m._id, sku: 'FB-25-' + color.toUpperCase(), sizeSystem: 'MX', size: '25', color, price: 899, cost: 400, minStock: 1 })
        .expect(201);
    const rows = async () =>
      (await request(app).get('/api/v1/stock/balances').query({ companyId: a.companyId, branchId: String(branch._id) }).set(headers(a.token))).body.data.items as Array<{ color: string; imageUrl: string | null; imageOtherColor: string | null }>;
    await upload(a, m._id, png(), 'image/png', '?color=Negro');
    let white = (await rows()).find((r) => r.color === 'Blanco')!;
    expect(white.imageUrl).toMatch(/^\/api\/v1\/media\//);
    expect(white.imageOtherColor).toBe('Negro');
    const generic = (await upload(a, m._id, png(90, 90))).body.data;
    white = (await rows()).find((r) => r.color === 'Blanco')!;
    expect(white.imageUrl!.split('?')[0]).toBe(generic.thumbUrl.split('?')[0]);
    expect(white.imageOtherColor).toBeNull();
    expect((await rows()).find((r) => r.color === 'Negro')!.imageOtherColor).toBeNull();
  });

  it('limita a 12 fotografías por modelo', async () => {
    const a = await tenant();
    const m = await shoe(a);
    for (let i = 0; i < media.MAX_IMAGES_PER_MODEL; i++) expect((await upload(a, m._id, png())).status).toBe(201);
    const res = await upload(a, m._id, png());
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Máximo 12/);
  });

  it('con MEDIA_STORAGE=mongodb guarda, entrega y elimina en la base (sin disco), aislado por empresa', async () => {
    process.env.MEDIA_STORAGE = 'mongodb';
    try {
      const a = await tenant();
      const b = await tenant();
      const m = await shoe(a);
      const original = png(200, 150, [200, 40, 40]);
      const res = await upload(a, m._id, original);
      expect(res.status).toBe(201);
      expect(companyFiles(a.companyId)).toHaveLength(0);
      const { MediaBlobModel } = await import('../../apps/api/src/models/MediaBlob.js');
      expect(await MediaBlobModel.countDocuments({ companyId: a.companyId.toLowerCase() })).toBe(1);
      const served = await fetchMedia(res.body.data.url);
      expect(served.status).toBe(200);
      expect(served.headers['content-type']).toBe('image/png');
      expect(Buffer.compare(served.body as Buffer, original)).toBe(0);
      // La firma es por empresa: la URL con otra empresa no entrega el archivo.
      expect((await fetchMedia(res.body.data.url.replace(a.companyId.toLowerCase(), b.companyId.toLowerCase()))).status).toBe(404);
      const del = await request(app).delete(`/api/v1/catalog/images/${res.body.data._id}`).set(headers(a.token)).query({ companyId: a.companyId });
      expect(del.status).toBe(200);
      expect(await MediaBlobModel.countDocuments({ companyId: a.companyId.toLowerCase() })).toBe(0);
      expect((await fetchMedia(res.body.data.url)).status).toBe(404);
    } finally {
      delete process.env.MEDIA_STORAGE;
    }
  });

  it('detecta formato y dimensiones por firma binaria', () => {
    expect(media.inspectImage(png(321, 123))).toMatchObject({ mime: 'image/png', width: 321, height: 123 });
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x01, 0x90, ...Array(40).fill(0)]);
    expect(media.inspectImage(jpeg)).toMatchObject({ mime: 'image/jpeg', width: 400, height: 300 });
    const webp = Buffer.alloc(40);
    webp.write('RIFF', 0, 'ascii');
    webp.write('WEBPVP8X', 8, 'ascii');
    webp.writeUIntLE(639, 24, 3);
    webp.writeUIntLE(479, 27, 3);
    expect(media.inspectImage(webp)).toMatchObject({ mime: 'image/webp', width: 640, height: 480 });
    expect(media.inspectImage(Buffer.from('MZ'.padEnd(64, '\0')))).toBeNull();
  });
});
