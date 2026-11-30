// Inventario de SOLO LECTURA de MongoDB: por cada base visible (sin admin/local/config), colecciones, documentos e índices.
// Sirve para verificar una copia de seguridad: ejecútalo contra producción y contra la restauración local y compara.
// Uso (PowerShell 7): $env:DB_COUNTS_URI = Read-Host -MaskInput 'URI'; npx tsx scripts/db-counts.ts [archivo-salida.json]
// Comparar dos inventarios: npx tsx scripts/db-counts.ts --compare a.json b.json
// Nunca imprime la URI ni el contenido de los documentos. No escribe en la base.
import { readFileSync, writeFileSync } from 'node:fs';
import mongoose from 'mongoose';

type Inventory = {
  basePorOmision: string;
  fecha: string;
  bases: Record<string, Record<string, { documentos: number; indices: number }>>;
  total: number;
};

if (process.argv[2] === '--compare') {
  const [a, b] = [process.argv[3], process.argv[4]].map((f) => JSON.parse(readFileSync(f!, 'utf8')) as Inventory);
  const diffs: string[] = [];
  for (const db of new Set([...Object.keys(a!.bases), ...Object.keys(b!.bases)])) {
    const ca = a!.bases[db] ?? {};
    const cb = b!.bases[db] ?? {};
    for (const col of new Set([...Object.keys(ca), ...Object.keys(cb)])) {
      const x = ca[col];
      const y = cb[col];
      if (!x || !y || x.documentos !== y.documentos || x.indices !== y.indices)
        diffs.push(`${db}.${col}: ${x ? `${x.documentos} docs/${x.indices} índices` : 'no existe'} ≠ ${y ? `${y.documentos} docs/${y.indices} índices` : 'no existe'}`);
    }
  }
  const colecciones = Object.values(a!.bases).reduce((s, c) => s + Object.keys(c).length, 0);
  if (diffs.length) {
    console.log('NO COINCIDEN (' + diffs.length + ' diferencias):\n' + diffs.join('\n'));
    process.exit(1);
  }
  console.log(`COINCIDEN: ${Object.keys(a!.bases).length} base(s), ${colecciones} colecciones, ${a!.total} documentos (mismos índices).`);
  process.exit(0);
}

const uri = process.env.DB_COUNTS_URI;
if (!uri) throw new Error('Define DB_COUNTS_URI (no se acepta por argumento para que no quede en el historial)');
const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 15000 }).asPromise();
try {
  const client = conn.getClient();
  const defaultDb = conn.db!.databaseName;
  // Todas las bases visibles: mongodump sin base en la URI las respalda todas. Si no hay permiso, solo la de la URI.
  const names = await conn
    .db!.admin()
    .listDatabases({ nameOnly: true })
    .then((r) => r.databases.map((d) => d.name).filter((n) => !['admin', 'local', 'config'].includes(n)))
    .catch(() => [defaultDb]);
  const bases: Inventory['bases'] = {};
  for (const name of names.sort()) {
    const db = client.db(name);
    const cols = (await db.listCollections({}, { nameOnly: true }).toArray())
      .map((c) => c.name)
      .filter((n) => !n.startsWith('system.'))
      .sort();
    bases[name] = {};
    for (const col of cols) {
      const c = db.collection(col);
      bases[name][col] = { documentos: await c.countDocuments(), indices: (await c.indexes()).length };
    }
  }
  const total = Object.values(bases).reduce((s, cols) => s + Object.values(cols).reduce((t, c) => t + c.documentos, 0), 0);
  const out: Inventory = { basePorOmision: defaultDb, fecha: new Date().toISOString(), bases, total };
  const json = JSON.stringify(out, null, 2);
  if (process.argv[2]) writeFileSync(process.argv[2], json);
  console.log(json);
} finally {
  await conn.close();
}
