import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
type DashboardSummary = {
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
  lowStock: { id: string; name: string; sku: string; minStock: number; quantity: number }[];
};
export const DashboardPage = () => {
  const { user, api } = useAuth();
  const perms = new Set(user?.roles.flatMap((r) => r.permissions) ?? []),
    canReports = perms.has('*') || perms.has('reports.read');
  const [d, setD] = useState<DashboardSummary | null>(null),
    [e, setE] = useState('');
  useEffect(() => {
    if (!canReports) return;
    api<DashboardSummary>('/dashboard/summary')
      .then(setD)
      .catch((x) => setE(x.message));
  }, [api, canReports]);
  return (
    <section>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Resumen ejecutivo</span>
          <h1>Hola, {user?.firstName || user?.username}</h1>
          <p>
            {canReports
              ? 'Estado actual de la operación de JAFORA ERP.'
              : 'Tu sesión está activa. Usa los módulos habilitados para tu rol.'}
          </p>
        </div>
        <span className="status-pill">
          {e ? 'Error de conexión' : d ? 'Datos actualizados' : 'Sesión activa'}
        </span>
      </div>
      {e && <p className="form-error">{e}</p>}
      {!canReports && (
        <div className="info-card">
          <h2>Acceso limitado</h2>
          <p>
            Tu rol no incluye reportes ejecutivos. Los módulos disponibles aparecen en el menú
            lateral.
          </p>
        </div>
      )}
      {d && (
        <>
          <div className="kpi-grid">
            <article>
              <span>Ventas</span>
              <strong>{d.kpis.sales}</strong>
              <small>$ {d.kpis.income.toFixed(2)} ingresos</small>
            </article>
            <article>
              <span>Compras</span>
              <strong>{d.kpis.purchases}</strong>
              <small>$ {d.kpis.expense.toFixed(2)} egresos</small>
            </article>
            <article>
              <span>Balance</span>
              <strong>$ {d.kpis.balance.toFixed(2)}</strong>
              <small>Flujo registrado</small>
            </article>
            <article>
              <span>Inventario</span>
              <strong>{d.kpis.inventoryUnits}</strong>
              <small>{d.kpis.lowStock} alertas de stock</small>
            </article>
          </div>
          <div className="operations-grid">
            <div className="info-card">
              <span className="eyebrow">Operación</span>
              <h2>Indicadores maestros</h2>
              <div className="metric-list">
                <p>
                  <b>{d.kpis.companies}</b> empresas
                </p>
                <p>
                  <b>{d.kpis.branches}</b> sucursales
                </p>
                <p>
                  <b>{d.kpis.customers}</b> clientes
                </p>
                <p>
                  <b>{d.kpis.suppliers}</b> proveedores
                </p>
                <p>
                  <b>{d.kpis.products}</b> productos
                </p>
              </div>
            </div>
            <div className="info-card">
              <span className="eyebrow">Atención</span>
              <h2>Stock bajo</h2>
              <div className="data-list">
                {d.lowStock.length ? (
                  d.lowStock.map((x: DashboardSummary['lowStock'][number]) => (
                    <article key={x.id}>
                      <div>
                        <strong>{x.name}</strong>
                        <span>
                          {x.sku} · mínimo {x.minStock}
                        </span>
                      </div>
                      <b>{x.quantity} unidades</b>
                    </article>
                  ))
                ) : (
                  <p>Sin alertas de stock.</p>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
