import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { LoadingState, EmptyState } from '../components/WorkspaceFeedback';
type Summary = {
  kpis: {
    sales: number;
    income: number;
    purchases: number;
    expense: number;
    balance: number;
    inventoryUnits: number;
    lowStock: number;
    companies: number;
    branches: number;
    customers: number;
    suppliers: number;
    products: number;
  };
  lowStock: Array<{ id: string; name: string; sku: string; minStock: number; quantity: number }>;
};
const money = (n: number) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);
export const DashboardPage = () => {
  const { user, api } = useAuth();
  const permissions = user?.roles.flatMap((r) => r.permissions) ?? [];
  const can = (p: string) => permissions.includes('*') || permissions.includes(p),
    canReports = can('reports.read');
  const [data, setData] = useState<Summary | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await api<Summary>('/dashboard/summary'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar el resumen');
    } finally {
      setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    if (canReports) void load();
  }, [load, canReports]);
  const tasks = [
    {
      to: '/pos',
      label: 'Registrar una venta',
      detail: 'Talla, color y cobro en un solo lugar',
      icon: '↗',
      permission: 'sales.create',
    },
    {
      to: '/stock',
      label: 'Revisar existencias',
      detail: 'Consulta y movimientos por sucursal',
      icon: '#',
      permission: 'inventory.read',
    },
    {
      to: '/purchases',
      label: 'Recibir mercancía',
      detail: 'Compras y entradas de inventario',
      icon: '↓',
      permission: 'purchases.create',
    },
    {
      to: '/customers',
      label: 'Atender a un cliente',
      detail: 'Datos de contacto y seguimiento',
      icon: '○',
      permission: 'customers.read',
    },
  ].filter((t) => can(t.permission));
  const max = Math.max(data?.kpis.income ?? 0, data?.kpis.expense ?? 0, 1);
  return (
    <section className="store-dashboard">
      <header className="dashboard-hero">
        <div>
          <span className="eyebrow">EL CONTROL DE TU TIENDA</span>
          <h1>Hola, {user?.firstName || user?.username}</h1>
          <p>Todo listo para tu próxima venta.</p>
        </div>
        {can('sales.create') && (
          <Link className="action-primary" to="/pos">
            + Nueva venta
          </Link>
        )}
      </header>
      <nav className="quick-tasks" aria-label="Acciones frecuentes">
        {tasks.map((t) => (
          <Link to={t.to} key={t.to}>
            <span aria-hidden="true">{t.icon}</span>
            <div>
              <strong>{t.label}</strong>
              <small>{t.detail}</small>
            </div>
            <b aria-hidden="true">→</b>
          </Link>
        ))}
      </nav>
      {loading && <LoadingState label="Actualizando el resumen de tu tienda…" />}
      {error && (
        <div className="form-error" role="alert">
          {error} <button onClick={() => void load()}>Reintentar</button>
        </div>
      )}
      {!canReports && (
        <EmptyState title="Tu punto de partida">
          Usa las acciones disponibles para tu rol. Los reportes requieren autorización.
        </EmptyState>
      )}
      {data && (
        <>
          <div className="section-heading">
            <h2>Tu operación, en cifras</h2>
            <button className="text-button" disabled={loading} onClick={() => void load()}>
              Actualizar datos ↻
            </button>
          </div>
          <div className="kpi-grid">
            {[
              [
                'Ingresos registrados',
                money(data.kpis.income),
                data.kpis.sales + ' ventas registradas',
              ],
              [
                'Egresos registrados',
                money(data.kpis.expense),
                data.kpis.purchases + ' compras recibidas',
              ],
              ['Balance de caja', money(data.kpis.balance), 'Ingresos menos egresos'],
              [
                'Pares en inventario',
                String(data.kpis.inventoryUnits),
                data.kpis.products + ' artículos activos',
              ],
            ].map(([label, value, hint]) => (
              <article key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
                <small>{hint}</small>
              </article>
            ))}
          </div>
          <div className="dashboard-columns">
            <section className="info-card attention-card">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">ATENCIÓN PRIORITARIA</span>
                  <h2>Stock bajo</h2>
                </div>
                <span className="count-badge">{data.kpis.lowStock}</span>
              </div>
              {data.lowStock.length ? (
                <div className="data-list">
                  {data.lowStock.map((x) => (
                    <article key={x.id}>
                      <div>
                        <strong>{x.name}</strong>
                        <span>
                          {x.sku} · mínimo {x.minStock}
                        </span>
                      </div>
                      <b className="stock-warning">{x.quantity} pares</b>
                    </article>
                  ))}
                </div>
              ) : (
                <EmptyState title="Existencias en orden">
                  No hay alertas de stock en este momento.
                </EmptyState>
              )}
              {can('inventory.read') && (
                <Link className="text-link" to="/stock">
                  Ir al inventario →
                </Link>
              )}
            </section>
            <section className="info-card cash-card">
              <span className="eyebrow">FLUJO ACUMULADO</span>
              <h2>Ingresos y egresos</h2>
              <p>Todos los movimientos registrados, incluidos ajustes y devoluciones.</p>
              {[
                ['Ingresos', data.kpis.income, 'income'],
                ['Egresos', data.kpis.expense, 'expense'],
              ].map(([name, value, color]) => (
                <div className="cash-meter" key={name}>
                  <div>
                    <span>{name}</span>
                    <strong>{money(Number(value))}</strong>
                  </div>
                  <div className="meter-track">
                    <div
                      className={'meter-fill ' + color}
                      style={{ width: (Number(value) / max) * 100 + '%' }}
                    />
                  </div>
                </div>
              ))}
              {can('finance.read') && (
                <Link to="/finance" className="text-link">
                  Consultar movimientos →
                </Link>
              )}
            </section>
          </div>
          <div className="store-context">
            <span>{data.kpis.branches} sucursales</span>
            <span>{data.kpis.customers} clientes</span>
            <span>{data.kpis.suppliers} proveedores</span>
            <span>Datos acumulados · sin filtro de fecha</span>
          </div>
        </>
      )}
    </section>
  );
};
