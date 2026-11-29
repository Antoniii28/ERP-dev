/**
 * Verificación de fotografías contra la demo local (datos sintéticos).
 *   npx tsx scripts/verify-photos-demo.ts ops       → operaciones (subir, reemplazar, principal, eliminar, permisos)
 *   npx tsx scripts/verify-photos-demo.ts snapshot  → guarda el inventario de fotos antes de reiniciar
 *   npx tsx scripts/verify-photos-demo.ts check     → tras reiniciar: mismas fotos, archivos y URL nuevas válidas
 * Escribe resultados en .qa-android/demo/verify-photos-<modo>.json (sin credenciales).
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const mode = process.argv[2] ?? 'ops';
const session = JSON.parse(readFileSync('.qa-android/demo/session.json', 'utf8')) as {
  apiUrl: string;
  companyId: string;
  dataDir: string;
  accounts: Array<{ email: string; password: string; role: string }>;
};
const origin = session.apiUrl.replace(/\/api\/v1$/, '');
const results: Array<{ check: string; ok: boolean; detail?: unknown }> = [];
const record = (check: string, ok: boolean, detail?: unknown) => {
  results.push({ check, ok, detail });
  console.warn((ok ? 'PASS ' : 'FAIL ') + check + (detail !== undefined ? ' · ' + JSON.stringify(detail) : ''));
};
const login = async (role: string) => {
  const acc = session.accounts.find((a) => a.role === role)!;
  const r = await fetch(session.apiUrl + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-JAFORA-Client': 'mobile' },
    body: JSON.stringify({ email: acc.email, password: acc.password }),
  });
  return String(((await r.json()) as { data: { accessToken: string } }).data.accessToken);
};
const call = async (token: string, method: string, path: string, body?: Buffer | object, type = 'application/json') => {
  const r = await fetch(session.apiUrl + path, {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': type },
    ...(body === undefined ? {} : { body: Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body) }),
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- respuestas JSON variables en un script de verificación
  return { status: r.status, body: (await r.json().catch(() => null)) as { data: any; message?: string } | null };
};
const mediaFiles = () => readdirSync(join(session.dataDir, 'media', session.companyId.toLowerCase()));
type Model = { _id: string; name: string; images: Array<{ _id: string; url: string; thumbUrl: string; isPrimary: boolean; color: string | null }> };
const models = async (token: string) => (await call(token, 'GET', `/catalog/models?companyId=${session.companyId}&limit=100`)).body!.data.items as Model[];

const admin = await login('Administrador');
if (mode === 'ops') {
  const all = await models(admin);
  const withPhotos = all.filter((m) => m.images.length);
  record('Modelos de demostración', all.length >= 15, { modelos: all.length, conFoto: withPhotos.length, sinFoto: all.length - withPhotos.length });
  const target = all.find((m) => m.name === 'Zapato de vestir Gala') ?? all.find((m) => !m.images.length)!;
  const variantsBefore = (await call(admin, 'GET', `/catalog/variants?companyId=${session.companyId}&productId=${target._id}&limit=100`)).body!.data.total;
  const filesBefore = mediaFiles().length;
  const assets = resolve('.qa-android/demo/photo-assets');
  const jpg = readFileSync(join(assets, readdirSync(assets).find((f) => f.includes('oxford-negro') && !f.endsWith('-t.jpg'))!));
  const jpg2 = readFileSync(join(assets, readdirSync(assets).find((f) => f.includes('loafer-cafe') && !f.endsWith('-t.jpg'))!));
  const up = await call(admin, 'POST', `/catalog/models/${target._id}/images?color=Negro`, jpg, 'image/jpeg');
  record('Subir JPG válido a modelo sin fotos (queda como principal)', up.status === 201 && up.body!.data.isPrimary === true, up.status);
  const served = await fetch(origin + up.body!.data.url);
  record('URL firmada entrega la imagen', served.status === 200 && served.headers.get('content-type') === 'image/jpeg', served.status);
  const second = await call(admin, 'POST', `/catalog/models/${target._id}/images`, jpg2, 'image/jpeg');
  record('Subir segunda fotografía (no principal)', second.status === 201 && second.body!.data.isPrimary === false, second.status);
  const primary = await call(admin, 'PATCH', `/catalog/images/${second.body!.data._id}`, { isPrimary: true });
  const list1 = (await call(admin, 'GET', `/catalog/models/${target._id}/images`)).body!.data as Model['images'];
  record('Cambiar fotografía principal', primary.status === 200 && list1[0]?._id === second.body!.data._id && list1.filter((i) => i.isPrimary).length === 1);
  const replaced = await call(admin, 'PUT', `/catalog/images/${up.body!.data._id}`, jpg2, 'image/jpeg');
  record('Reemplazar fotografía conserva color', replaced.status === 200 && replaced.body!.data.color === 'Negro' && replaced.body!.data.url !== up.body!.data.url, replaced.status);
  const fake = await call(admin, 'POST', `/catalog/models/${target._id}/images`, Buffer.from('MZ esto no es una imagen'.padEnd(300, '.')), 'image/jpeg');
  record('Rechazar archivo falso con tipo image/jpeg', fake.status === 400, fake.body?.message);
  const seller = await login('Vendedor');
  const sellerUp = await call(seller, 'POST', `/catalog/models/${target._id}/images`, jpg, 'image/jpeg');
  const sellerDel = await call(seller, 'DELETE', `/catalog/images/${second.body!.data._id}`);
  const sellerList = await call(seller, 'GET', `/catalog/models/${target._id}/images`);
  record('Vendedor: ve fotos, no sube ni elimina', sellerList.status === 200 && sellerUp.status === 403 && sellerDel.status === 403, [sellerList.status, sellerUp.status, sellerDel.status]);
  for (const id of [up.body!.data._id, second.body!.data._id]) await call(admin, 'DELETE', `/catalog/images/${id}`);
  const after = (await call(admin, 'GET', `/catalog/models/${target._id}/images`)).body!.data as unknown[];
  const variantsAfter = (await call(admin, 'GET', `/catalog/variants?companyId=${session.companyId}&productId=${target._id}&limit=100`)).body!.data.total;
  const stillModel = (await models(admin)).some((m) => m._id === target._id);
  record('Eliminar fotografías no borra modelo ni variantes', after.length === 0 && stillModel && variantsAfter === variantsBefore, { variantsBefore, variantsAfter });
  record('Sin archivos huérfanos tras eliminar', mediaFiles().length === filesBefore, { filesBefore, filesAfter: mediaFiles().length });
} else if (mode === 'snapshot') {
  const snap = (await models(admin)).flatMap((m) => m.images.map((i) => ({ model: m.name, id: i._id, color: i.color, primary: i.isPrimary, file: i.url.split('?')[0]!.split('/').pop() })));
  writeFileSync('.qa-android/demo/photos-before-restart.json', JSON.stringify(snap, null, 2));
  record('Inventario de fotos guardado', snap.length > 0, { fotos: snap.length, archivos: mediaFiles().length });
} else {
  const before = JSON.parse(readFileSync('.qa-android/demo/photos-before-restart.json', 'utf8')) as Array<{ id: string; file: string; primary: boolean }>;
  const now = (await models(admin)).flatMap((m) => m.images);
  const same = before.every((b) => now.some((n) => n._id === b.id && n.url.split('?')[0]!.endsWith(b.file) && n.isPrimary === b.primary));
  record('Mismas fotografías tras reiniciar (ids, archivos y principal)', same && now.length === before.length, { antes: before.length, despues: now.length });
  let okUrls = 0;
  for (const img of now) if ((await fetch(origin + img.thumbUrl)).status === 200) okUrls++;
  record('Todas las miniaturas se descargan tras reiniciar', okUrls === now.length, { ok: okUrls, total: now.length });
}
writeFileSync(`.qa-android/demo/verify-photos-${mode}.json`, JSON.stringify({ mode, at: new Date().toISOString(), results }, null, 2));
process.exit(results.every((r) => r.ok) ? 0 : 1);
