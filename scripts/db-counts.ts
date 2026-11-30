// Inventario de SOLO LECTURA de una base MongoDB: colecciones, documentos e índices.
// Sirve para verificar una copia de seguridad: ejecútalo contra producción y contra la restauración local y compara.
// Uso (PowerShell): $env:DB_COUNTS_URI = Read-Host -MaskInput 'URI'; npx tsx scripts/db-counts.ts [archivo-salida.json]
// Nunca imprime la URI ni el contenido de los documentos. No escribe en la base.
import { writeFileSync } from 'node:fs';
import mongoose from 'mongoose';

const uri = process.env.DB_COUNTS_URI;
if (!uri) throw new Error('Define DB_COUNTS_URI (no se acepta por argumento para que no quede en el historial)');
const conn = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 15000, readPreference: 'secondaryPreferred' }).asPromise();
try {
  const db = conn.db!;
  const collections = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .filter((n) => !n.startsWith('system.'))
    .sort();
  const result: Record<string, { documentos: number; indices: number }> = {};
  for (const name of collections) {
    const col = db.collection(name);
    result[name] = { documentos: await col.countDocuments(), indices: (await col.indexes()).length };
  }
  // Bases visibles para el usuario (sin system): ayuda a confirmar en cuál guarda datos la API.
  // Si la URI no indica base, la API usa «test», igual que este script.
  const bases = await db.admin().listDatabases({ nameOnly: true }).then((r) => r.databases.map((d) => d.name).filter((n) => !['admin', 'local', 'config'].includes(n))).catch(() => 'sin permiso para listar');
  const out = { base: db.databaseName, basesVisibles: bases, fecha: new Date().toISOString(), colecciones: result, total: Object.values(result).reduce((s, c) => s + c.documentos, 0) };
  const json = JSON.stringify(out, null, 2);
  if (process.argv[2]) writeFileSync(process.argv[2], json);
  console.log(json);
} finally {
  await conn.close();
}
