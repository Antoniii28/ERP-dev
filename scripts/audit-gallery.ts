// Genera INDICE.md y galerías HTML locales (hojas de contacto) de una carpeta de auditoría.
// Uso: npx tsx scripts/audit-gallery.ts <carpeta-auditoria>
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const ROOT = resolve(process.argv[2]!);
// Título y documento principal configurables (auditoría o entrega final).
const LABEL = process.env.JAFORA_GALLERY_LABEL ?? 'Auditoría';
const REPORT = existsSync(join(ROOT, 'INFORME-FINAL.md')) ? 'INFORME-FINAL.md' : 'INFORME-AUDITORIA.md';
type Entry = { file: string; module: string; role: string; viewport: string; description: string; kind?: string };
const indexed = JSON.parse(readFileSync(join(ROOT, '00-resumen/index.json'), 'utf8')) as Entry[];
const byFile = new Map<string, Entry>();
for (const e of indexed) byFile.set(e.file, e); // la última descripción prevalece
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.png') ? [p] : [];
  });
const extra: Record<string, string> = {};
const android = existsSync(join(ROOT, '15-android/android-recorrido.json'))
  ? (JSON.parse(readFileSync(join(ROOT, '15-android/android-recorrido.json'), 'utf8')) as Array<{ file?: string; step: string }>)
  : [];
for (const a of android) if (a.file) extra['15-android/' + a.file] = a.step;
// Capturas Android copiadas de una auditoría anterior: se etiquetan explícitamente como HISTÓRICAS.
const historic = existsSync(join(ROOT, '15-android-historico/android-recorrido.json'))
  ? (JSON.parse(readFileSync(join(ROOT, '15-android-historico/android-recorrido.json'), 'utf8')) as Array<{ file?: string; step: string }>)
  : [];
for (const a of historic) if (a.file) extra['15-android-historico/' + a.file] = 'HISTÓRICO (APK del 29/11 01:34, sin fotografías): ' + a.step;
const conservar: Record<string, string> = {
  'validacion-campos-vacios.png': 'App nativa: validación de campos vacíos al iniciar sesión.',
  'error-credenciales.png': 'App nativa: mensaje «Correo o contraseña incorrectos» (credencial ficticia mal escrita por la automatización).',
  'estado-sin-conexion-modo-avion.png': 'App nativa con modo avión activo: «No hay conexión con JAFORA».',
  'defecto-modal-bajo-barra-de-estado-antes.png': 'Defecto detectado (corregido en 1138e08): el panel de detalle de modelo quedaba bajo la barra de estado y su botón Cerrar no respondía.',
};
for (const [f, d] of Object.entries(conservar)) extra['15-android/_conservar/' + f] = d;
extra['01-inicio-sesion/10-recuperacion-solicitud-respuesta-generica.png'] = 'Recuperación (30/11): con un correo inexistente la respuesta es la misma que con uno real.';
extra['01-inicio-sesion/11-recuperacion-enlace-incompleto.png'] = 'Recuperación (30/11): enlace sin token; el botón queda deshabilitado.';
extra['01-inicio-sesion/12-recuperacion-enlace-invalido-o-caducado.png'] = 'Recuperación (30/11): token inventado rechazado por la API con «inválido o ha expirado».';
// Intentos del 30/11 en el emulador: registro con resultado por captura (PASS o BLOCKED).
for (const dir of ['15-android-apk-1736', '15-android-x86-0024']) {
  const p = join(ROOT, dir, 'android-recorrido.json');
  if (!existsSync(p)) continue;
  const rec = JSON.parse(readFileSync(p, 'utf8')) as { apk: string; capturas: Array<{ file: string; resultado: string; nota: string }> };
  for (const c of rec.capturas) extra[dir + '/' + c.file] = `${c.resultado} — ${c.nota} (30/11, ${rec.apk})`;
}
const files = walk(ROOT).map((p) => relative(ROOT, p).split(sep).join('/'));
const rows = files.map((f) => {
  const e = byFile.get(f);
  const top = f.split('/')[0]!;
  const pdfPage = f.startsWith('16-pdf-generados/paginas/') ? 'Página renderizada del PDF ' + f.split('/').pop()!.replace(/-p(\d+)\.png$/, ' (p. $1)') : undefined;
  return {
    file: f,
    module: top,
    role: e?.role ?? (top.startsWith('15-android') ? 'Administrador / Vendedor (app nativa)' : top === '16-pdf-generados' ? 'Administrador' : '—'),
    viewport: e?.viewport ?? (top.startsWith('15-android') ? '1080x2400 (emulador)' : top === '16-pdf-generados' ? 'Carta, 100 ppp' : '—'),
    description: e?.description ?? extra[f] ?? pdfPage ?? 'Captura de verificación.',
    full: f.endsWith('-completa.png'),
  };
});
rows.sort((a, b) => a.file.localeCompare(b.file, 'es'));
const modules = [...new Set(rows.map((r) => r.module))];
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
let md = '# Índice de evidencias — ' + LABEL + ' JAFORA ' + ROOT.split(sep).pop() + '\n\n';
md += `Total de capturas PNG: **${rows.length}** (de ellas ${rows.filter((r) => r.full).length} de página completa). Datos 100% sintéticos de la demostración local.\n\n`;
md += 'Abre `galeria.html` para revisar por módulo. Cada fila indica módulo, rol, resolución y la operación mostrada.\n\n';
for (const m of modules) {
  const list = rows.filter((r) => r.module === m);
  md += `## ${m} (${list.length})\n\n| Archivo | Rol | Resolución | Qué muestra |\n|---|---|---|---|\n`;
  for (const r of list) md += `| \`${r.file}\` | ${r.role} | ${r.viewport} | ${r.description.replace(/\|/g, '/')} |\n`;
  md += '\n';
}
writeFileSync(join(ROOT, 'INDICE.md'), md);
const page = (title: string, body: string) => `<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>:root{color-scheme:light}body{margin:0;font:14px/1.45 system-ui,Segoe UI,sans-serif;background:#f5f7fa;color:#121a26}header{position:sticky;top:0;background:#0f1d33;color:#fff;padding:12px 20px;z-index:2}header a{color:#7fd9dd}main{padding:16px 20px;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}figure{margin:0;background:#fff;border:1px solid #e3e8ef;border-radius:10px;overflow:hidden}figure img{width:100%;height:220px;object-fit:cover;object-position:top;display:block;border-bottom:1px solid #e3e8ef;background:#eef2f6}figcaption{padding:8px 10px;font-size:12px}figcaption b{display:block;font-size:12px;word-break:break-all}figcaption span{color:#667387}nav{display:flex;gap:10px;flex-wrap:wrap;padding:16px 20px}nav a{background:#fff;border:1px solid #cdd5df;border-radius:999px;padding:6px 12px;color:#0b6f78;text-decoration:none;font-weight:600}</style></head><body>${body}</body></html>`;
for (const m of modules) {
  const list = rows.filter((r) => r.module === m);
  const figs = list
    .map((r) => {
      const rel = relative(join(ROOT, m), join(ROOT, r.file)).split(sep).join('/');
      return `<figure><a href="${esc(rel)}" target="_blank"><img loading="lazy" src="${esc(rel)}" alt="${esc(r.description)}"></a><figcaption><b>${esc(r.file.split('/').slice(1).join('/'))}</b>${esc(r.description)}<br><span>${esc(r.role)} · ${esc(r.viewport)}</span></figcaption></figure>`;
    })
    .join('');
  writeFileSync(join(ROOT, m, 'galeria.html'), page('Galería · ' + m, `<header><a href="../galeria.html">← Todas las galerías</a> · <b>${esc(m)}</b> (${list.length} capturas)</header><main>${figs}</main>`));
}
writeFileSync(
  join(ROOT, 'galeria.html'),
  page('Galerías — ' + LABEL + ' JAFORA', `<header><b>${esc(LABEL)} JAFORA</b> · ${rows.length} capturas · <a href="INDICE.md">INDICE.md</a> · <a href="${REPORT}">${REPORT}</a></header><nav>${modules.map((m) => `<a href="${m}/galeria.html">${esc(m)} (${rows.filter((r) => r.module === m).length})</a>`).join('')}</nav>`),
);
const count = (p: (r: (typeof rows)[number]) => boolean) => rows.filter(p).length;
const summary = {
  total: rows.length,
  web: count((r) => !['14-responsive', '16-pdf-generados'].includes(r.module) && !r.module.startsWith('15-android')),
  responsive: count((r) => r.module === '14-responsive'),
  android: count((r) => r.module.startsWith('15-android')),
  pdfPaginas: count((r) => r.module === '16-pdf-generados'),
};
writeFileSync(join(ROOT, '00-resumen/conteo-capturas.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary));
