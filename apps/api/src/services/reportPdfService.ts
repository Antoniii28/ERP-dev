import type { businessReport } from './reportService.js';
export const reportTypes = ['executive', 'sales', 'purchases', 'inventory', 'finance'] as const;
export type ReportType = (typeof reportTypes)[number];
type ReportData = Awaited<ReturnType<typeof businessReport>>;
const titles: Record<ReportType, string> = {
  executive: 'Reporte Ejecutivo',
  sales: 'Reporte de ventas',
  purchases: 'Reporte de compras',
  inventory: 'Reporte de inventario',
  finance: 'Reporte financiero',
};
const clean = (s: unknown) =>
  String(s ?? '')
    .normalize('NFC')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[^\x20-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const escape = (s: unknown) =>
  clean(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const money = (n: number) => '$ ' + n.toFixed(2);
const date = (v: unknown) => new Date(v as string).toISOString().slice(0, 10);
const status = (v: string) =>
  (
    ({
      completed: 'Completada',
      cancelled: 'Cancelada',
      income: 'Ingreso',
      expense: 'Egreso',
    }) as Record<string, string>
  )[v] ?? v;
const wrap = (s: unknown, max: number) => {
  const words = clean(s).match(new RegExp('.{1,' + max + '}(?:\\s|$)|.{1,' + max + '}', 'g')) ?? [
    '',
  ];
  return words.map((s) => s.trim());
};
export const buildReportPdf = (data: ReportData, type: ReportType = 'executive') => {
  const pages: string[][] = [];
  let commands: string[] = [];
  let y = 0;
  const text = (
    value: unknown,
    x: number,
    top: number,
    size = 9,
    bold = false,
    color = '0.08 0.18 0.24',
  ) =>
    commands.push(
      color + ' rg',
      'BT',
      '/' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf',
      '1 0 0 1 ' + x + ' ' + top + ' Tm',
      '(' + escape(value) + ') Tj',
      'ET',
    );
  const rect = (x: number, top: number, w: number, h: number, color: string) =>
    commands.push(color + ' rg', x + ' ' + top + ' ' + w + ' ' + h + ' re f');
  const newPage = () => {
    commands = [];
    pages.push(commands);
    rect(0, 750, 612, 92, '0.06 0.16 0.22');
    rect(40, 777, 4, 34, '0.20 0.83 0.74');
    text('JAFORA', 56, 806, 20, true, '1 1 1');
    text(titles[type], 56, 784, 11, false, '0.75 0.90 0.93');
    text(
      'Generado ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
      360,
      805,
      8,
      false,
      '0.75 0.90 0.93',
    );
    text(clean(data.identity.company).slice(0, 94), 40, 727, 11, true);
    text('Sucursal: ' + clean(data.identity.branch).slice(0, 85), 40, 710, 9);
    text(
      'Fechas UTC: ' +
        (data.scope.from ?? 'inicio') +
        ' a ' +
        (data.scope.to ?? 'hoy') +
        ' | Moneda: MXN',
      40,
      694,
      8,
    );
    y = 668;
  };
  const need = (height: number) => {
    if (y - height < 64) newPage();
  };
  const paragraph = (s: string) => {
    for (const part of wrap(s, 112)) {
      need(14);
      text(part, 40, y, 8);
      y -= 13;
    }
    y -= 8;
  };
  const heading = (s: string) => {
    need(52);
    text(s, 40, y, 13, true);
    y -= 24;
  };
  type Column = { label: string; width: number };
  const table = (title: string, columns: Column[], rows: unknown[][]) => {
    const header = () => {
      heading(title);
      rect(40, y - 7, 532, 22, '0.90 0.95 0.96');
      let x = 46;
      for (const c of columns) {
        text(c.label, x, y, 8, true);
        x += c.width;
      }
      y -= 25;
    };
    header();
    if (!rows.length) {
      paragraph('Sin registros para los filtros seleccionados.');
      return;
    }
    for (const [index, row] of rows.entries()) {
      const cells = row.map((v, i) => wrap(v, Math.max(6, Math.floor(columns[i]!.width / 4.8))));
      const height = Math.max(...cells.map((c) => c.length)) * 12 + 12;
      if (y - height < 64) {
        newPage();
        header();
      }
      if (index % 2 === 0) rect(40, y - height + 5, 532, height, '0.97 0.98 0.99');
      let x = 46;
      cells.forEach((lines, i) => {
        lines.forEach((part, j) => text(part, x, y - 7 - j * 12, 8));
        x += columns[i]!.width;
      });
      y -= height;
    }
    y -= 22;
  };
  newPage();
  heading('Resumen del período');
  const cards = [
    ['Ventas netas', data.summary.salesTotal],
    ['Compras', data.summary.purchaseTotal],
    ['Ingresos', data.summary.income],
    ['Egresos', data.summary.expense],
    ['Balance', data.summary.balance],
  ] as const;
  cards.forEach(([label, value], i) => {
    const x = 40 + i * 108;
    rect(x, y - 37, 100, 54, '0.92 0.96 0.97');
    text(label, x + 8, y, 8);
    text(money(value), x + 8, y - 22, 10, true);
  });
  y -= 64;
  paragraph(data.basis);
  if (type === 'executive' || type === 'sales') {
    heading('Venta neta por sucursal');
    const max = Math.max(1, ...data.byBranch.map((b) => b.salesTotal));
    for (const b of data.byBranch) {
      need(37);
      text(clean(b.name).slice(0, 49), 40, y, 8);
      text(money(b.salesTotal), 465, y, 8, true);
      y -= 13;
      rect(40, y, (Math.max(0, b.salesTotal) / max) * 400, 7, '0.08 0.48 0.51');
      y -= 22;
    }
    y -= 10;
  }
  if (type === 'executive')
    table(
      'Desempeño por sucursal',
      [
        { label: 'Sucursal', width: 160 },
        { label: 'Venta neta', width: 100 },
        { label: 'Compras', width: 100 },
        { label: 'Balance caja', width: 172 },
      ],
      data.byBranch.map((b) => [
        b.name,
        money(b.salesTotal),
        money(b.purchaseTotal),
        money(b.balance),
      ]),
    );
  if (type === 'executive' || type === 'sales')
    table(
      'Ventas recientes - neto vigente',
      [
        { label: 'Fecha UTC', width: 77 },
        { label: 'Documento / estado', width: 220 },
        { label: 'Original', width: 100 },
        { label: 'Neto vigente', width: 135 },
      ],
      data.sales.map((s) => [
        date(s.createdAt),
        String(s._id) + ' / ' + status(s.status),
        money(s.total),
        money(s.status === 'cancelled' ? 0 : s.total - (s.refundedTotal ?? 0)),
      ]),
    );
  if (type === 'executive' || type === 'purchases')
    table(
      'Compras recientes - vigentes',
      [
        { label: 'Fecha UTC', width: 77 },
        { label: 'Documento / estado', width: 220 },
        { label: 'Original', width: 100 },
        { label: 'Vigente', width: 135 },
      ],
      data.purchases.map((p) => [
        date(p.createdAt),
        String(p._id) + ' / ' + status(p.status),
        money(p.total),
        money(p.status === 'cancelled' ? 0 : p.total),
      ]),
    );
  if (type === 'sales')
    table(
      'Productos y variantes vendidos',
      [
        { label: 'SKU / artículo', width: 330 },
        { label: 'Pares netos', width: 80 },
        { label: 'Venta neta', width: 122 },
      ],
      data.topProducts.map((p) => [p.sku + ' / ' + p.label, p.quantity, money(p.total)]),
    );
  if (type === 'inventory') {
    heading('Inventario actual');
    paragraph(
      data.inventory.inventoryUnits +
        ' pares; ' +
        data.inventory.variants +
        ' variantes activas; ' +
        data.inventory.lowStock +
        ' alertas por sucursal. El inventario es actual, no histórico.',
    );
    table(
      'Alertas de stock',
      [
        { label: 'SKU', width: 130 },
        { label: 'Artículo / sucursal', width: 290 },
        { label: 'Saldo', width: 55 },
        { label: 'Mínimo', width: 57 },
      ],
      data.inventory.alerts.map((a) => [a.sku, a.name, a.quantity, a.minStock]),
    );
    if (data.inventory.truncated)
      paragraph('Se muestran las primeras 100 alertas; existen más alertas autorizadas.');
  }
  if (type === 'finance')
    table(
      'Movimientos financieros recientes',
      [
        { label: 'Fecha UTC', width: 75 },
        { label: 'Tipo / categoría', width: 200 },
        { label: 'Referencia', width: 145 },
        { label: 'Importe', width: 112 },
      ],
      data.finance.map((f) => [
        date(f.createdAt),
        status(f.type) + ' / ' + f.category,
        String(f._id),
        money(f.amount),
      ]),
    );
  paragraph(
    'Alcance: resumen de todos los documentos del filtro. Detalle acotado a 50 ventas, 50 compras, 100 movimientos financieros, 25 artículos y 100 alertas según el tipo seleccionado. No equivale a un libro contable completo.',
  );
  pages.forEach((page, index) => {
    commands = page;
    text('JAFORA ERP | Uso administrativo', 40, 30, 8);
    text('Página ' + (index + 1) + ' de ' + pages.length, 475, 30, 8);
  });
  const compatibility = [
    '% Ventas totales: ' + money(data.summary.salesTotal),
    '% Compras totales: ' + money(data.summary.purchaseTotal),
    '% Ingresos: ' + money(data.summary.income),
    '% Egresos: ' + money(data.summary.expense),
    '% Balance: ' + money(data.summary.balance),
  ].join('\n');
  const objects: string[] = [
    '',
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  const ids: number[] = [];
  for (const page of pages) {
    const id = objects.length;
    ids.push(id);
    const stream = compatibility + '\n' + page.join('\n');
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' +
        (id + 1) +
        ' 0 R >>',
      '<< /Length ' +
        Buffer.byteLength(stream, 'latin1') +
        ' >>\nstream\n' +
        stream +
        '\nendstream',
    );
  }
  objects[2] =
    '<< /Type /Pages /Kids [' +
    ids.map((id) => id + ' 0 R').join(' ') +
    '] /Count ' +
    ids.length +
    ' >>';
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 1; i < objects.length; i++) {
    offsets[i] = Buffer.byteLength(pdf, 'latin1');
    pdf += i + ' 0 obj\n' + objects[i] + '\nendobj\n';
  }
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += 'xref\n0 ' + objects.length + '\n0000000000 65535 f \n';
  for (let i = 1; i < objects.length; i++)
    pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  pdf +=
    'trailer\n<< /Size ' + objects.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(pdf, 'latin1');
};
