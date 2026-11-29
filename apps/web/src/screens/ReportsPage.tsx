import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../auth/WorkspaceContext';
import {
  Alert,
  Card,
  Drawer,
  Empty,
  Icon,
  NoAccess,
  PageHead,
  SkeletonRows,
  StatusBadge,
  dateShort,
  dateTime,
  errorText,
  folio,
  money,
  number,
  pairs,
  type IconName, plural
} from '../components/ui';
import { BarList, ColumnChart } from '../components/ui/Charts';

type Doc = { _id: string; createdAt: string; total: number; status: string; refundedTotal?: number; branchId?: { name?: string } | string };
type Report = {
  identity: { company: string; branch: string };
  summary: { salesTotal: number; purchaseTotal: number; income: number; expense: number; balance: number };
  sales: Doc[];
  purchases: Doc[];
  finance: Array<{ _id: string; createdAt: string; type: string; category: string; amount: number; sourceType: string }>;
  byBranch: Array<{ branchId: string; name: string; sales: number; salesTotal: number; purchases: number; purchaseTotal: number; income: number; expense: number; balance: number }>;
  topProducts: Array<{ productId: string; variantId: string | null; sku: string; label: string; quantity: number; total: number }>;
  inventory: { products: number; variants: number; inventoryUnits: number; lowStock: number; alerts: Array<{ id: string; name: string; sku: string; quantity: number; minStock: number; branchName?: string }>; truncated: boolean };
  limits: { recentSales: number; recentPurchases: number; recentFinance: number; topProducts: number };
  basis: string;
};
type Trend = { trend: Array<{ date: string; sales: number; count: number }>; summary: { salesCount: number; averageTicket: number } };
type ReportType = 'executive' | 'sales' | 'purchases' | 'inventory' | 'finance';
const types: Array<{ id: ReportType; name: string; icon: IconName; detail: string }> = [
  { id: 'executive', name: 'Resumen ejecutivo', icon: 'chart', detail: 'Ventas, compras, flujo y desempeño por sucursal' },
  { id: 'sales', name: 'Ventas y variantes', icon: 'receipt', detail: 'Modelos más vendidos y detalle de tickets' },
  { id: 'purchases', name: 'Compras recibidas', icon: 'truck', detail: 'Entradas de mercancía por sucursal' },
  { id: 'inventory', name: 'Inventario y alertas', icon: 'boxes', detail: 'Pares actuales y tallas por reponer' },
  { id: 'finance', name: 'Movimientos financieros', icon: 'wallet', detail: 'Ingresos y egresos registrados' },
];
/** Fecha LOCAL AAAA-MM-DD (no UTC): después de las 18:00 en México, UTC ya es el día siguiente. */
const iso = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const presets = () => {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const prevStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const prevEnd = new Date(monthStart.getTime() - 86400000);
  return [
    { id: 'month', label: 'Este mes', from: iso(monthStart), to: iso(now) },
    { id: '30d', label: 'Últimos 30 días', from: iso(new Date(now.getTime() - 29 * 86400000)), to: iso(now) },
    { id: 'prev', label: 'Mes anterior', from: iso(prevStart), to: iso(prevEnd) },
    { id: 'all', label: 'Todo el historial', from: '', to: '' },
  ];
};
const branchOf = (d: Doc) => (typeof d.branchId === 'object' ? d.branchId?.name ?? '' : '');
const sourceLabel: Record<string, string> = { sale: 'Venta', purchase: 'Compra', manual: 'Manual', sale_refund: 'Devolución', purchase_cancel: 'Cancelación de compra' };

export const ReportsPage = () => {
  const { api, download, user } = useAuth();
  const ws = useWorkspace();
  const enabled = ws.can('reports.read');
  const [type, setType] = useState<ReportType>('executive');
  const [company, setCompany] = useState(ws.companyId);
  const [branch, setBranch] = useState(ws.branchId);
  const [preset, setPreset] = useState('30d');
  const [from, setFrom] = useState(presets()[1]!.from);
  const [to, setTo] = useState(presets()[1]!.to);
  const [filter, setFilter] = useState('');
  const [data, setData] = useState<Report | null>(null);
  const [trend, setTrend] = useState<Trend | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState<'' | 'preview' | 'download'>('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const generation = useRef(0);
  useEffect(() => setCompany((c) => c || ws.companyId), [ws.companyId]);

  const build = useCallback(
    () =>
      new URLSearchParams({
        ...(company || user?.companyId ? { companyId: company || user!.companyId! } : {}),
        ...(branch ? { branchId: branch } : {}),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
      }).toString(),
    [company, branch, from, to, user],
  );
  const apply = () => {
    if (from && to && from > to) {
      setError('La fecha inicial no puede ser posterior a la final.');
      return;
    }
    setPreview(null);
    setFilter(build());
  };
  useEffect(() => {
    if (enabled && ws.ready && !filter) setFilter(build());
  }, [enabled, ws.ready, filter, build]);

  const load = useCallback(async () => {
    if (!filter) return;
    const id = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const [report, overview] = await Promise.all([
        api<Report>('/reports/summary?' + filter),
        new URLSearchParams(filter).get('companyId') ? api<Trend>('/dashboard/overview?' + filter).catch(() => null) : Promise.resolve(null),
      ]);
      if (id !== generation.current) return;
      setData(report);
      setTrend(overview);
    } catch (e) {
      if (id === generation.current) setError(errorText(e, 'No se pudo generar el reporte.'));
    } finally {
      if (id === generation.current) setLoading(false);
    }
  }, [api, filter]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const exportPdf = async (previewOnly: boolean) => {
    setError('');
    setExporting(previewOnly ? 'preview' : 'download');
    try {
      const { blob, filename } = await download('/reports/summary/pdf?' + filter + '&type=' + type);
      const url = URL.createObjectURL(blob);
      if (previewOnly) {
        // Los navegadores móviles no muestran PDF dentro de un iframe: se abre con el visor del sistema.
        if (window.matchMedia('(max-width: 760px)').matches) {
          window.open(url, '_blank', 'noopener');
          return;
        }
        setPreview(url);
        return;
      }
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(errorText(e, 'No se pudo generar el PDF.'));
    } finally {
      setExporting('');
    }
  };

  const companyBranches = ws.branches;
  const applied = new URLSearchParams(filter);
  const periodText = applied.get('from') || applied.get('to') ? (applied.get('from') ? dateShort(applied.get('from')! + 'T12:00:00Z') : 'inicio') + ' – ' + (applied.get('to') ? dateShort(applied.get('to')! + 'T12:00:00Z') : 'hoy') : 'Todo el historial';
  const series = useMemo(() => {
    if (!trend || !applied.get('from') || !applied.get('to')) return [];
    const map = new Map(trend.trend.map((d) => [d.date, d]));
    const out = [];
    for (let d = new Date(applied.get('from') + 'T00:00:00Z'); iso(d) <= applied.get('to')!; d.setUTCDate(d.getUTCDate() + 1)) {
      const key = iso(d);
      out.push({ key, label: new Date(key + 'T12:00:00Z').toLocaleDateString('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' }), value: map.get(key)?.sales ?? 0, detail: plural(map.get(key)?.count ?? 0, 'venta') });
    }
    return out.length <= 92 ? out : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trend, filter]);

  if (!enabled) return <NoAccess title="Reportes" />;
  const current = types.find((t) => t.id === type)!;
  return (
    <div className="page">
      <PageHead
        title="Reportes"
        description="Consulta la información en pantalla y descárgala como PDF con el mismo filtro."
        actions={
          <>
            <button className="btn" onClick={() => void exportPdf(true)} disabled={!!exporting || loading || !filter}>
              <Icon name="eye" /> {exporting === 'preview' ? 'Generando…' : 'Vista previa'}
            </button>
            <button className="btn btn--primary" onClick={() => void exportPdf(false)} disabled={!!exporting || loading || !filter}>
              <Icon name="download" /> {exporting === 'download' ? 'Generando…' : 'Exportar PDF'}
            </button>
          </>
        }
      />
      <div className="card card--pad">
        <div className="toolbar" style={{ alignItems: 'flex-end' }}>
          {ws.companies.length > 1 && (
            <label className="field" style={{ minWidth: 180 }}>
              Empresa
              <select aria-label="Empresa" value={company} onChange={(e) => { setCompany(e.target.value); setBranch(''); }}>
                {!user?.companyId && <option value="">Todas las empresas autorizadas</option>}
                {ws.companies.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field" style={{ minWidth: 170 }}>
            Sucursal
            <select aria-label="Sucursal" value={branch} onChange={(e) => setBranch(e.target.value)}>
              <option value="">Todas las sucursales</option>
              {companyBranches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field" style={{ minWidth: 160 }}>
            Periodo
            <select
              aria-label="Periodo"
              value={preset}
              onChange={(e) => {
                setPreset(e.target.value);
                const p = presets().find((x) => x.id === e.target.value);
                if (p) {
                  setFrom(p.from);
                  setTo(p.to);
                }
              }}
            >
              {presets().map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
              <option value="custom">Personalizado</option>
            </select>
          </label>
          <label className="field" style={{ minWidth: 140 }}>
            Desde
            <input type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPreset('custom'); }} />
          </label>
          <label className="field" style={{ minWidth: 140 }}>
            Hasta
            <input type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPreset('custom'); }} />
          </label>
          <button className="btn btn--primary" onClick={apply} disabled={loading} style={{ marginLeft: 'auto' }}>
            <Icon name="filter" /> Aplicar filtros
          </button>
        </div>
      </div>

      <div className="split split--reports">
        <div className="card" role="radiogroup" aria-label="Contenido del PDF">
          <div className="card__head" style={{ minHeight: 40 }}>
            <h2>Tipo de reporte</h2>
          </div>
          <div className="list">
            {types.map((t) => (
              <button
                key={t.id}
                role="radio"
                aria-checked={type === t.id}
                className="list__item"
                onClick={() => { setType(t.id); setPreview(null); }}
                style={{ background: type === t.id ? 'var(--primary-soft)' : undefined, alignItems: 'flex-start' }}
              >
                <span className="timeline__dot" style={type === t.id ? { background: 'var(--primary)', color: '#fff' } : undefined}>
                  <Icon name={t.icon} />
                </span>
                <span className="list__main">
                  <span className="list__title">{t.name}</span>
                  <span className="list__sub" style={{ whiteSpace: 'normal' }}>{t.detail}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="stack" aria-busy={loading}>
          {error && <Alert tone="error" action={<button className="btn btn--sm" onClick={() => void load()}>Reintentar</button>}>{error}</Alert>}
          {data && (
            <div className="row row--between row--wrap small text-2">
              <span>
                <strong className="text-2">{current.name}</strong> · {data.identity.company} · {data.identity.branch} · {periodText}
              </span>
              {loading && <span className="row"><span className="spinner" /> Actualizando…</span>}
            </div>
          )}
          {!data ? (
            <div className="card"><SkeletonRows rows={8} /></div>
          ) : (
            <>
              {type !== 'inventory' && (
                <section className="kpis" aria-label="Totales del filtro">
                  <div className="kpi"><span className="kpi__label">Ventas netas</span><span className="kpi__value">{money(data.summary.salesTotal)}</span>{trend && <span className="kpi__meta">{number(trend.summary.salesCount)} tickets · promedio {money(trend.summary.averageTicket)}</span>}</div>
                  <div className="kpi"><span className="kpi__label">Compras recibidas</span><span className="kpi__value">{money(data.summary.purchaseTotal)}</span></div>
                  <div className="kpi"><span className="kpi__label">Ingresos</span><span className="kpi__value">{money(data.summary.income)}</span></div>
                  <div className="kpi"><span className="kpi__label">Egresos</span><span className="kpi__value">{money(data.summary.expense)}</span></div>
                  <div className="kpi"><span className="kpi__label">Flujo neto</span><span className="kpi__value" style={{ color: data.summary.balance < 0 ? 'var(--danger)' : undefined }}>{money(data.summary.balance)}</span><span className="kpi__meta">no equivale a utilidad</span></div>
                </section>
              )}
              {type === 'executive' && (
                <>
                  {series.length > 0 && (
                    <Card title="Ventas netas por día" subtitle="Pasa el cursor sobre una barra para ver el detalle">
                      <ColumnChart points={series} title="Ventas netas por día" height={170} />
                    </Card>
                  )}
                  <BranchTable data={data} />
                </>
              )}
              {type === 'sales' && (
                <>
                  <div className="grid-2">
                    <Card title="Modelos y variantes más vendidos" subtitle={'Top ' + data.limits.topProducts + ' por venta neta'}>
                      {data.topProducts.length ? <BarList rows={data.topProducts.slice(0, 8).map((p) => ({ key: p.sku, label: p.label, value: p.total, sub: pairs(p.quantity) }))} format={money} /> : <Empty compact icon="shoe" title="Sin ventas en el periodo" />}
                    </Card>
                    <Card title="Ventas por sucursal">
                      <BarList rows={data.byBranch.map((b) => ({ key: b.branchId, label: b.name, value: b.salesTotal, sub: plural(b.sales, 'ticket') }))} format={money} />
                    </Card>
                  </div>
                  <DocTable title="Tickets del periodo" docs={data.sales} limit={data.limits.recentSales} kind="sale" />
                </>
              )}
              {type === 'purchases' && (
                <>
                  <Card title="Compras por sucursal">
                    <BarList rows={data.byBranch.map((b) => ({ key: b.branchId, label: b.name, value: b.purchaseTotal, sub: b.purchases + ' compras' }))} format={money} color="var(--chart-3)" />
                  </Card>
                  <DocTable title="Compras del periodo" docs={data.purchases} limit={data.limits.recentPurchases} kind="purchase" />
                </>
              )}
              {type === 'inventory' && (
                <>
                  <section className="kpis" aria-label="Inventario actual">
                    <div className="kpi"><span className="kpi__label">Pares en inventario</span><span className="kpi__value">{number(data.inventory.inventoryUnits)}</span><span className="kpi__meta">al momento de consultar</span></div>
                    <div className="kpi"><span className="kpi__label">Modelos / artículos</span><span className="kpi__value">{number(data.inventory.products)}</span></div>
                    <div className="kpi"><span className="kpi__label">Variantes (SKU)</span><span className="kpi__value">{number(data.inventory.variants)}</span></div>
                    <div className="kpi"><span className="kpi__label">Alertas de reposición</span><span className="kpi__value" style={{ color: 'var(--warning)' }}>{number(data.inventory.lowStock)}</span></div>
                  </section>
                  <Card title="Tallas por reponer" subtitle={data.inventory.truncated ? 'Se muestran las primeras 100 alertas; el PDF indica el mismo límite.' : 'Existencia en o por debajo del mínimo por sucursal'} flush>
                    {data.inventory.alerts.length ? (
                      <div className="table-wrap" style={{ maxHeight: 420 }}>
                        <table className="table table--compact">
                          <thead><tr><th>Artículo</th><th>SKU</th><th className="num">Existencia</th><th className="num">Mínimo</th></tr></thead>
                          <tbody>
                            {data.inventory.alerts.map((a) => (
                              <tr key={a.id}>
                                <td className="table__primary">{a.name}</td>
                                <td className="mono">{a.sku}</td>
                                <td className="num"><span className={'stock-pill ' + (a.quantity <= 0 ? 'stock-pill--out' : 'stock-pill--low')}>{a.quantity}</span></td>
                                <td className="num">{a.minStock}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <Empty compact icon="checkCircle" title="Sin alertas de reposición" />
                    )}
                  </Card>
                </>
              )}
              {type === 'finance' && (
                <>
                  <BranchTable data={data} />
                  <Card title="Movimientos del periodo" subtitle={data.finance.length >= data.limits.recentFinance ? 'Se muestran los ' + data.limits.recentFinance + ' más recientes; los totales consideran todos.' : undefined} flush>
                    <div className="table-wrap" style={{ maxHeight: 420 }}>
                      <table className="table table--compact">
                        <thead><tr><th>Fecha</th><th>Concepto</th><th>Origen</th><th className="num">Importe</th></tr></thead>
                        <tbody>
                          {data.finance.map((f) => (
                            <tr key={f._id}>
                              <td className="nowrap">{dateTime(f.createdAt)}</td>
                              <td>{f.category}</td>
                              <td>{sourceLabel[f.sourceType] ?? f.sourceType}</td>
                              <td className="num strong" style={{ color: f.type === 'income' ? 'var(--success)' : undefined }}>{f.type === 'income' ? '+' : '−'}{money(f.amount)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                </>
              )}
              <p className="muted small">{data.basis}</p>
            </>
          )}
        </div>
      </div>

      {preview && (
        <Drawer wide title={'Vista previa · ' + current.name} subtitle="Mismo contenido y filtros que el archivo descargable" onClose={() => setPreview(null)}
          footer={
            <>
              <button className="btn" onClick={() => setPreview(null)} aria-label="Cerrar vista previa">Cerrar vista previa</button>
              <button className="btn btn--primary" onClick={() => void exportPdf(false)}><Icon name="download" /> Exportar PDF</button>
            </>
          }
        >
          <iframe src={preview} title="Vista previa del reporte PDF" style={{ width: '100%', height: 'calc(100vh - 170px)', border: '1px solid var(--border)', borderRadius: 8 }} />
        </Drawer>
      )}
    </div>
  );
};

const BranchTable = ({ data }: { data: Report }) => (
  <section className="card" aria-labelledby="branch-performance">
    <div className="card__head"><h2 id="branch-performance">Desempeño por sucursal</h2></div>
    <div className="table-wrap" role="region" aria-label="Desempeño por sucursal">
      <table className="table">
        <thead>
          <tr>
            <th>Sucursal</th>
            <th className="num">Tickets</th>
            <th className="num">Ventas netas</th>
            <th className="num">Compras</th>
            <th className="num">Ingresos</th>
            <th className="num">Egresos</th>
            <th className="num">Flujo</th>
          </tr>
        </thead>
        <tbody>
          {data.byBranch.map((b) => (
            <tr key={b.branchId}>
              <td className="table__primary">{b.name}</td>
              <td className="num">{number(b.sales)}</td>
              <td className="num">{money(b.salesTotal)}</td>
              <td className="num">{money(b.purchaseTotal)}</td>
              <td className="num">{money(b.income)}</td>
              <td className="num">{money(b.expense)}</td>
              <td className="num strong" style={{ color: b.balance < 0 ? 'var(--danger)' : undefined }}>{money(b.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </section>
);

const DocTable = ({ title, docs, limit, kind }: { title: string; docs: Doc[]; limit: number; kind: 'sale' | 'purchase' }) => (
  <Card title={title} subtitle={docs.length >= limit ? 'Se muestran los ' + limit + ' documentos más recientes (mismo límite que el PDF). Los totales consideran todos.' : docs.length + ' documentos'} flush>
    {docs.length ? (
      <div className="table-wrap" style={{ maxHeight: 420 }}>
        <table className="table table--compact">
          <thead><tr><th>Folio</th><th>Fecha</th><th>Sucursal</th><th className="num">Total</th>{kind === 'sale' && <th className="num">Devuelto</th>}<th>Estado</th></tr></thead>
          <tbody>
            {docs.map((d) => (
              <tr key={d._id}>
                <td className="mono">#{folio(d._id)}</td>
                <td className="nowrap">{dateTime(d.createdAt)}</td>
                <td>{branchOf(d)}</td>
                <td className="num">{money(d.total)}</td>
                {kind === 'sale' && <td className="num">{d.refundedTotal ? money(d.refundedTotal) : '—'}</td>}
                <td><StatusBadge status={kind === 'purchase' && d.status === 'completed' ? 'received' : d.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <Empty compact icon="inbox" title="Sin documentos en el periodo" />
    )}
  </Card>
);
