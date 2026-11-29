import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../auth/WorkspaceContext';
import {
  Alert,
  Badge,
  Card,
  Empty,
  Icon,
  PageHead,
  SkeletonRows,
  StatusBadge,
  dateTime,
  errorText,
  folio,
  money,
  number,
  pairs,
  type IconName, plural
} from '../components/ui';
import { BarList, ColumnChart } from '../components/ui/Charts';

type Overview = {
  summary: {
    salesTotal: number;
    salesCount: number;
    averageTicket: number;
    previousSalesTotal: number | null;
    previousSalesCount: number | null;
    purchaseTotal: number;
    income: number;
    expense: number;
    balance: number;
    openOrders: number;
    openFollowups?: number;
  };
  trend: Array<{ date: string; sales: number; count: number; income: number; expense: number }>;
  byBranch: Array<{ branchId: string; name: string; sales: number; salesTotal: number }>;
  topProducts: Array<{
    productId?: string;
    sku: string;
    label: string;
    quantity: number;
    total: number;
  }>;
  topModels?: Array<{ productId: string; name: string; quantity: number; total: number }>;
  inventory: {
    products: number;
    variants: number;
    inventoryUnits: number;
    lowStock: number;
    outOfStock?: number;
    lowStockVariants?: number;
    alerts: Array<{
      id: string;
      name: string;
      sku: string;
      quantity: number;
      minStock: number;
      branchName: string;
    }>;
  };
  recentSales: Array<{
    _id: string;
    createdAt: string;
    total: number;
    status: string;
    items: number;
    branch: string;
  }>;
};

const periods = [
  { id: 'today', label: 'Hoy', days: 1 },
  { id: '7d', label: '7 días', days: 7 },
  { id: '30d', label: '30 días', days: 30 },
  { id: 'month', label: 'Este mes', days: 0 },
] as const;
type PeriodId = (typeof periods)[number]['id'];
/** Fecha LOCAL AAAA-MM-DD (no UTC): después de las 18:00 en México, UTC ya es el día siguiente. */
const iso = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const range = (id: PeriodId) => {
  const to = new Date();
  const from = new Date(to);
  if (id === 'month') from.setUTCDate(1);
  else from.setUTCDate(to.getUTCDate() - (periods.find((p) => p.id === id)!.days - 1));
  return { from: iso(from), to: iso(to) };
};
const shortDay = (d: string) =>
  new Date(d + 'T12:00:00Z').toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

const Delta = ({ now, before }: { now: number; before: number | null }) => {
  if (before === null) return null;
  if (!before)
    return now ? (
      <span className="delta delta--flat">sin ventas en el periodo anterior</span>
    ) : null;
  const pct = ((now - before) / before) * 100;
  const tone = Math.abs(pct) < 0.5 ? 'flat' : pct > 0 ? 'up' : 'down';
  return (
    <span
      className={'delta delta--' + tone}
      title="Comparado con el periodo anterior de la misma duración"
    >
      {tone !== 'flat' && <Icon name={pct > 0 ? 'arrowUp' : 'arrowDown'} size={12} />}
      {Math.abs(pct).toLocaleString('es-MX', { maximumFractionDigits: 1 })}% vs. periodo anterior
    </span>
  );
};

export const DashboardPage = () => {
  const { user, api } = useAuth();
  const ws = useWorkspace();
  const canReports = ws.can('reports.read');
  const [period, setPeriod] = useState<PeriodId>(() => {
    try {
      return (localStorage.getItem('jafora.dashboard.period') as PeriodId) || '30d';
    } catch {
      return '30d';
    }
  });
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { from, to } = useMemo(() => range(period), [period]);

  const load = useCallback(async () => {
    if (!ws.companyId && !user?.companyId) return;
    setLoading(true);
    setError('');
    try {
      const q = new URLSearchParams({ from, to });
      if (ws.companyId) q.set('companyId', ws.companyId);
      if (ws.branchId) q.set('branchId', ws.branchId);
      setData(await api<Overview>('/dashboard/overview?' + q));
    } catch (e) {
      setError(errorText(e, 'No se pudo cargar el resumen.'));
    } finally {
      setLoading(false);
    }
  }, [api, from, to, ws.companyId, ws.branchId, user?.companyId]);
  useEffect(() => {
    if (canReports && ws.ready) void load();
  }, [load, canReports, ws.ready]);

  const choose = (id: PeriodId) => {
    setPeriod(id);
    try {
      localStorage.setItem('jafora.dashboard.period', id);
    } catch {
      /* preferencia en memoria */
    }
  };

  const series = useMemo(() => {
    if (!data) return [];
    const map = new Map(data.trend.map((d) => [d.date, d]));
    const out = [];
    for (let d = new Date(from + 'T00:00:00Z'); iso(d) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
      const key = iso(d);
      const row = map.get(key);
      out.push({
        key,
        label: shortDay(key),
        value: row?.sales ?? 0,
        detail: (row?.count ?? 0) + ((row?.count ?? 0) === 1 ? ' venta' : ' ventas'),
      });
    }
    return out;
  }, [data, from, to]);

  const quickAll: Array<{ to: string; label: string; icon: IconName; ok: boolean }> = [
    { to: '/pos', label: 'Nueva venta', icon: 'pos', ok: ws.can('sales.create') },
    {
      to: '/stock',
      label: 'Consultar existencias',
      icon: 'boxes',
      ok: ws.canAny(['inventory.read']),
    },
    {
      to: '/purchases?nuevo=recepcion',
      label: 'Registrar compra recibida',
      icon: 'truck',
      ok: ws.can('purchases.create'),
    },
    {
      to: '/purchase-orders',
      label: 'Recibir órdenes de compra',
      icon: 'inbox',
      ok: ws.can('purchases.receive'),
    },
    {
      to: '/stock?estado=bajo',
      label: 'Ver tallas por reponer',
      icon: 'alert',
      ok: ws.can('inventory.read') && !canReports,
    },
    { to: '/catalog', label: 'Buscar calzado', icon: 'shoe', ok: ws.can('products.read') },
    { to: '/reports', label: 'Reporte PDF', icon: 'report', ok: canReports },
  ];
  const quick = quickAll.filter((q) => q.ok);

  const attention = data
    ? [
        data.inventory.lowStock > 0 && {
          tone: 'warning' as const,
          icon: 'boxes' as const,
          title: number(data.inventory.lowStock) + (data.inventory.lowStock === 1 ? ' talla por sucursal en o bajo el mínimo' : ' tallas por sucursal en o bajo el mínimo'),
          sub: 'Revisa tallas por reponer antes de que se agoten.',
          to: '/stock?estado=bajo',
          action: 'Ver existencias',
        },
        ws.canAny(['purchases.read', 'purchases.receive']) &&
          data.summary.openOrders > 0 && {
            tone: 'info' as const,
            icon: 'truck' as const,
            title:
              data.summary.openOrders +
              (data.summary.openOrders === 1
                ? ' orden de compra pendiente'
                : ' órdenes de compra pendientes'),
            sub: 'Mercancía pedida que aún no se recibe completa.',
            to: '/purchase-orders',
            action: 'Recibir',
          },
        ws.can('finance.read') &&
          data.summary.expense > data.summary.income && {
            tone: 'danger' as const,
            icon: 'wallet' as const,
            title: 'Egresos mayores que ingresos en el periodo',
            sub:
              'Diferencia de ' +
              money(data.summary.expense - data.summary.income) +
              '. Incluye compras de mercancía.',
            to: '/finance',
            action: 'Ver finanzas',
          },
        ws.can('crm.read') &&
          (data.summary.openFollowups ?? 0) > 0 && {
            tone: 'info' as const,
            icon: 'users' as const,
            title: data.summary.openFollowups + ' seguimientos de clientes abiertos',
            sub: 'Llamadas, apartados o pendientes registrados con clientes.',
            to: '/crm',
            action: 'Atender',
          },
        data.summary.salesCount === 0 && {
          tone: 'info' as const,
          icon: 'receipt' as const,
          title: 'Sin ventas registradas en el periodo',
          sub: 'Cambia el periodo o la sucursal para ver más datos.',
          to: '',
          action: '',
        },
      ].filter(Boolean as unknown as <T>(x: T | false) => x is T)
    : [];

  // Agrupa las variantes vendidas por modelo (la API devuelve el detalle por variante).
  const topModels = useMemo(() => {
    if (data?.topModels)
      return data.topModels.map((m) => ({
        key: m.productId,
        name: m.name,
        quantity: m.quantity,
        total: m.total,
      }));
    const map = new Map<string, { key: string; name: string; quantity: number; total: number }>();
    for (const p of data?.topProducts ?? []) {
      const key = p.productId ?? p.label.split(' · ')[0]!;
      const m = map.get(key) ?? { key, name: p.label.split(' · ')[0]!, quantity: 0, total: 0 };
      m.quantity += p.quantity;
      m.total += p.total;
      map.set(key, m);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [data]);
  const name = user?.firstName || user?.username;
  return (
    <div className="page">
      <PageHead
        title={'Hola, ' + name}
        description={
          !canReports ? (
            <>{ws.branchName || 'Todas las sucursales'} · accesos de tu rol</>
          ) : (
            <>
              {ws.branchName || 'Todas las sucursales'} ·{' '}
              {periods.find((p) => p.id === period)!.label.toLocaleLowerCase()}
            </>
          )
        }
        actions={
          <>
            {canReports && (
              <div className="seg" role="group" aria-label="Periodo">
                {periods.map((p) => (
                  <button key={p.id} aria-pressed={period === p.id} onClick={() => choose(p.id)}>
                    {p.label}
                  </button>
                ))}
              </div>
            )}
            {canReports && (
              <button
                className="btn btn--icon"
                onClick={() => void load()}
                disabled={loading}
                aria-label="Actualizar datos"
                title="Actualizar datos"
              >
                <Icon name="refresh" />
              </button>
            )}
            {ws.can('sales.create') && (
              <Link className="btn btn--primary hide-phone" to="/pos">
                <Icon name="plus" /> Nueva venta
              </Link>
            )}
          </>
        }
      />

      {!canReports && (
        <Card title="Accesos de tu rol">
          <div className="grid-3">
            {quick.map((q) => (
              <Link key={q.to} to={q.to} className="model-tile">
                <span className="thumb">
                  <Icon name={q.icon} className="icon--lg" />
                </span>
                <span className="model-tile__name">{q.label}</span>
              </Link>
            ))}
          </div>
          <p className="muted small" style={{ marginTop: 12 }}>
            Las cifras del negocio se muestran a los roles con permiso de reportes.
          </p>
        </Card>
      )}

      {error && (
        <Alert
          tone="error"
          action={
            <button className="btn btn--sm" onClick={() => void load()}>
              Reintentar
            </button>
          }
        >
          {error}
        </Alert>
      )}

      {canReports && !data && !error && (
        <div className="card">
          <SkeletonRows rows={6} />
        </div>
      )}

      {data && (
        <>
          <section className="kpis" aria-label="Indicadores del periodo" aria-busy={loading}>
            <div className="kpi">
              <span className="kpi__label">Ventas netas</span>
              <span className="kpi__value">{money(data.summary.salesTotal)}</span>
              <span className="kpi__meta">
                <Delta now={data.summary.salesTotal} before={data.summary.previousSalesTotal} />
              </span>
            </div>
            <div className="kpi">
              <span className="kpi__label">Tickets</span>
              <span className="kpi__value">{number(data.summary.salesCount)}</span>
              <span className="kpi__meta">ventas completadas</span>
            </div>
            <div className="kpi">
              <span className="kpi__label">Ticket promedio</span>
              <span className="kpi__value">{money(data.summary.averageTicket)}</span>
              <span className="kpi__meta">venta neta ÷ tickets</span>
            </div>
            <div className="kpi">
              <span className="kpi__label">Pares en inventario</span>
              <span className="kpi__value">{number(data.inventory.inventoryUnits)}</span>
              <span className="kpi__meta">{number(data.inventory.variants)} variantes · hoy</span>
            </div>
            <div className="kpi">
              <span className="kpi__label">Alertas de stock</span>
              <span
                className="kpi__value"
                style={{ color: data.inventory.lowStock ? 'var(--warning)' : undefined }}
              >
                {number(data.inventory.lowStock)}
              </span>
              <span className="kpi__meta" title="Cada alerta es una talla y color en una sucursal que está en su mínimo o por debajo">
                {data.inventory.outOfStock != null
                  ? `${number(data.inventory.outOfStock)} agotadas · ${number(data.inventory.lowStock - data.inventory.outOfStock)} bajas`
                  : 'tallas por sucursal en o bajo mínimo'}
              </span>
            </div>
          </section>

          <div className="split split--dash">
            <div className="stack" style={{ gap: 'var(--s-4)' }}>
              <Card
                title="Ventas netas por día"
                subtitle="Descontando devoluciones · pasa el cursor sobre una barra para ver el detalle"
                actions={
                  ws.can('sales.read') && (
                    <Link to="/sales" className="btn btn--sm btn--ghost">
                      Ver ventas <Icon name="chevronRight" />
                    </Link>
                  )
                }
              >
                {data.summary.salesCount ? (
                  <ColumnChart points={series} title="Ventas netas por día" height={224} />
                ) : (
                  <Empty compact icon="chart" title="Sin ventas en este periodo" />
                )}
              </Card>
              <Card title="Modelos más vendidos" subtitle="Pares netos y venta del periodo">
                {data.topProducts.length ? (
                  <BarList
                    rows={topModels.slice(0, 5).map((m) => ({
                      key: m.key,
                      label: m.name,
                      value: m.total,
                      sub: pairs(m.quantity),
                    }))}
                    format={money}
                  />
                ) : (
                  <Empty compact icon="shoe" title="Aún no hay ventas" />
                )}
              </Card>
            </div>
            <Card title="Necesita atención" flush>
              {attention.length ? (
                <div className="list">
                  {attention.map((a) =>
                    a.to ? (
                      <Link className="list__item" to={a.to} key={a.title}>
                        <span
                          className={'timeline__dot'}
                          style={{ background: `var(--${a.tone}-bg)`, color: `var(--${a.tone})` }}
                        >
                          <Icon name={a.icon} />
                        </span>
                        <span className="list__main">
                          <span className="list__title" style={{ whiteSpace: 'normal' }}>
                            {a.title}
                          </span>
                          <span className="list__sub" style={{ whiteSpace: 'normal' }}>
                            {a.sub}
                          </span>
                        </span>
                        <span className="btn btn--sm">{a.action}</span>
                      </Link>
                    ) : (
                      <div className="list__item" key={a.title}>
                        <span className="timeline__dot">
                          <Icon name={a.icon} />
                        </span>
                        <span className="list__main">
                          <span className="list__title">{a.title}</span>
                          <span className="list__sub" style={{ whiteSpace: 'normal' }}>
                            {a.sub}
                          </span>
                        </span>
                      </div>
                    ),
                  )}
                </div>
              ) : (
                <Empty compact icon="checkCircle" title="Todo en orden">
                  Sin alertas de stock, compras pendientes ni flujo negativo.
                </Empty>
              )}
              {data.inventory.alerts.length > 0 && (
                <>
                  <div
                    className="card__head"
                    style={{ borderTop: '1px solid var(--border)', minHeight: 40 }}
                  >
                    <h3>Por reponer</h3>
                    <span className="muted small">existencia / mínimo</span>
                  </div>
                  <div className="list">
                    {data.inventory.alerts.slice(0, 5).map((a) => (
                      <div className="list__item" key={a.id} style={{ paddingBlock: 6 }}>
                        <span className="list__main">
                          <span className="list__title">
                            {a.name.replace(' · ' + a.branchName, '')}
                          </span>
                          <span className="list__sub">
                            {a.branchName} · {a.sku}
                          </span>
                        </span>
                        <span
                          className={
                            'stock-pill ' +
                            (a.quantity <= 0 ? 'stock-pill--out' : 'stock-pill--low')
                          }
                        >
                          {a.quantity}/{a.minStock}
                        </span>
                      </div>
                    ))}
                  </div>
                  {data.inventory.lowStock > 5 && ws.can('inventory.read') && (
                    <div className="card__foot">
                      <span className="muted">{data.inventory.lowStock - 5} más por reponer</span>
                      <Link to="/stock?estado=bajo" className="btn btn--sm btn--ghost">
                        Ver lista completa <Icon name="chevronRight" />
                      </Link>
                    </div>
                  )}
                </>
              )}
            </Card>
          </div>

          <div className="grid-2">
            {ws.can('finance.read') ? (
              <Card
                title="Flujo de caja registrado"
                subtitle="Ingresos y egresos del periodo; no equivale a utilidad"
                actions={
                  <Link to="/finance" className="btn btn--sm btn--ghost">
                    Detalle <Icon name="chevronRight" />
                  </Link>
                }
              >
                <BarList
                  rows={[
                    {
                      key: 'in',
                      label: 'Ingresos',
                      value: data.summary.income,
                      color: 'var(--chart-1)',
                    },
                    {
                      key: 'out',
                      label: 'Egresos',
                      value: data.summary.expense,
                      color: 'var(--chart-2)',
                      sub: 'incluye compras',
                    },
                  ]}
                  format={money}
                />
                <div className="totals" style={{ marginTop: 12 }}>
                  <div className="totals__row strong">
                    <span>Flujo neto</span>
                    <span
                      style={{
                        color: data.summary.balance < 0 ? 'var(--danger)' : 'var(--success)',
                      }}
                    >
                      {money(data.summary.balance)}
                    </span>
                  </div>
                </div>
              </Card>
            ) : (
              <Card title="Ventas por sucursal">
                <BarList
                  rows={data.byBranch.map((b) => ({
                    key: b.branchId,
                    label: b.name,
                    value: b.salesTotal,
                    sub: plural(b.sales, 'ticket'),
                  }))}
                  format={money}
                />
              </Card>
            )}
            <Card
              title="Últimas ventas"
              flush
              actions={
                ws.can('sales.read') && (
                  <Link to="/sales" className="btn btn--sm btn--ghost">
                    Todas <Icon name="chevronRight" />
                  </Link>
                )
              }
            >
              {data.recentSales.length ? (
                <div className="list">
                  {data.recentSales.slice(0, 6).map((s) => (
                    <div className="list__item" key={s._id} style={{ paddingBlock: 7 }}>
                      <span className="list__main">
                        <span className="list__title">
                          Venta #{folio(s._id)}{' '}
                          {s.status !== 'completed' && <StatusBadge status={s.status} />}
                        </span>
                        <span className="list__sub">
                          {dateTime(s.createdAt)} · {s.branch} · {s.items}{' '}
                          {s.items === 1 ? 'par' : 'pares'}
                        </span>
                      </span>
                      <span className="list__end strong">{money(s.total)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty compact icon="receipt" title="Sin ventas recientes" />
              )}
            </Card>
          </div>

          {ws.can('finance.read') && !ws.branchId && data.byBranch.length > 1 && (
            <Card title="Resultados por sucursal" flush>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Sucursal</th>
                      <th className="num">Tickets</th>
                      <th className="num">Ventas netas</th>
                      <th className="num">Participación</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byBranch.map((b) => (
                      <tr key={b.branchId}>
                        <td className="table__primary">{b.name}</td>
                        <td className="num">{number(b.sales)}</td>
                        <td className="num">{money(b.salesTotal)}</td>
                        <td className="num">
                          {data.summary.salesTotal
                            ? Math.round((b.salesTotal / data.summary.salesTotal) * 100)
                            : 0}
                          %
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
          <p className="muted small">
            <Badge plain>Base de cálculo</Badge> Ventas netas por fecha del documento (días en UTC),
            con devoluciones descontadas. Inventario al momento de consultar.
          </p>
        </>
      )}
    </div>
  );
};
