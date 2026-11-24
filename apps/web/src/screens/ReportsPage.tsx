import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
type Choice = { _id: string; name: string; companyId?: string };
type Report = {
  summary: {
    salesTotal: number;
    purchaseTotal: number;
    income: number;
    expense: number;
    balance: number;
  };
  sales: Array<{
    _id: string;
    createdAt: string;
    total: number;
    status: string;
    refundedTotal?: number;
  }>;
  purchases: Array<{ _id: string; createdAt: string; total: number; status: string }>;
  byBranch: Array<{
    branchId: string;
    name: string;
    sales: number;
    salesTotal: number;
    purchaseTotal: number;
    income: number;
    expense: number;
    balance: number;
  }>;
  topProducts: Array<{
    productId: string;
    variantId: string | null;
    sku: string;
    label: string;
    quantity: number;
    total: number;
  }>;
  inventory: {
    products: number;
    variants: number;
    inventoryUnits: number;
    lowStock: number;
    alerts: Array<{ id: string; name: string; sku: string; quantity: number; minStock: number }>;
    truncated: boolean;
  };
  basis: string;
};
const money = (value: number) => '$ ' + value.toFixed(2);
export const ReportsPage = () => {
  const { user, api, download } = useAuth();
  const enabled =
    user?.roles.some(
      (r) => r.permissions.includes('*') || r.permissions.includes('reports.read'),
    ) ?? false;
  const [companies, setCompanies] = useState<Choice[]>([]),
    [branches, setBranches] = useState<Choice[]>([]);
  const [company, setCompany] = useState(user?.companyId ?? ''),
    [branch, setBranch] = useState(''),
    [from, setFrom] = useState(''),
    [to, setTo] = useState('');
  const [data, setData] = useState<Report | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [exporting, setExporting] = useState(false);
  const [filter, setFilter] = useState(() =>
      new URLSearchParams(user?.companyId ? { companyId: user.companyId } : {}).toString(),
    ),
    generation = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    api<{ companies: Choice[]; branches: Choice[] }>('/reports/lookups')
      .then((result) => {
        if (current) {
          setCompanies(result.companies);
          setBranches(result.branches);
        }
      })
      .catch((e) => {
        if (current) setError(e instanceof Error ? e.message : 'No se pudieron cargar los filtros');
      });
    return () => {
      current = false;
    };
  }, [api, enabled]);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    setError('');
    setData(null);
    try {
      const result = await api<Report>('/reports/summary?' + filter);
      if (current === generation.current) setData(result);
    } catch (e) {
      if (current === generation.current)
        setError(e instanceof Error ? e.message : 'No se pudieron cargar los reportes');
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [api, filter]);
  useEffect(() => {
    if (enabled) void load();
  }, [load, enabled]);
  const apply = () => {
    if (from && to && from > to) {
      setError('La fecha inicial no puede ser posterior a la final');
      return;
    }
    setPreview(null);
    setFilter(
      new URLSearchParams({
        ...(company ? { companyId: company } : {}),
        ...(branch ? { branchId: branch } : {}),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
      }).toString(),
    );
  };
  const [reportType, setReportType] = useState('executive');
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const exportPdf = async (previewOnly = false) => {
    setError('');
    setExporting(true);
    try {
      const { blob, filename } = await download(
        '/reports/summary/pdf?' + filter + '&type=' + reportType,
      );
      const url = URL.createObjectURL(blob);
      if (previewOnly) {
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
      setError(e instanceof Error ? e.message : 'No se pudo exportar el PDF');
    } finally {
      setExporting(false);
    }
  };
  if (!enabled)
    return (
      <section>
        <h1>Reportes ejecutivos</h1>
        <p>No tienes permiso para consultar reportes.</p>
      </section>
    );
  return (
    <div className="catalog-page">
      <header className="page-heading">
        <div>
          <h1>Reportes ejecutivos</h1>
          <p>Ventas netas, compras recibidas y flujo financiero registrado.</p>
        </div>
        <div className="report-actions">
          <button disabled={loading || exporting || !data} onClick={() => void exportPdf(true)}>
            Vista previa
          </button>
          <button
            className="primary-button"
            disabled={loading || exporting || !data}
            onClick={() => void exportPdf()}
          >
            {exporting ? 'Exportando…' : 'Exportar PDF'}
          </button>
        </div>
      </header>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <section className="panel">
        <label>
          Contenido del PDF
          <select
            value={reportType}
            disabled={exporting}
            onChange={(e) => {
              setReportType(e.target.value);
              setPreview(null);
            }}
          >
            <option value="executive">Resumen ejecutivo</option>
            <option value="sales">Ventas y variantes</option>
            <option value="purchases">Compras recibidas</option>
            <option value="inventory">Inventario y alertas</option>
            <option value="finance">Movimientos financieros</option>
          </select>
        </label>
        <div className="form-grid">
          <label>
            Empresa
            <select
              value={company}
              disabled={loading || exporting}
              onChange={(e) => {
                setCompany(e.target.value);
                setBranch('');
              }}
            >
              <option value="">Todas las empresas autorizadas</option>
              {companies.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sucursal
            <select
              value={branch}
              disabled={!company || loading || exporting}
              onChange={(e) => setBranch(e.target.value)}
            >
              <option value="">Todas las sucursales</option>
              {branches
                .filter((b) => b.companyId === company)
                .map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Desde (UTC)
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            Hasta (UTC)
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        <button disabled={loading || exporting} onClick={apply}>
          Aplicar filtros
        </button>
        <button disabled={loading || exporting} onClick={() => void load()}>
          Actualizar reporte
        </button>
      </section>
      {preview && (
        <section className="report-preview">
          <div className="section-heading">
            <h2>Vista previa del PDF</h2>
            <button onClick={() => setPreview(null)}>Cerrar vista previa</button>
          </div>
          <iframe src={preview} title="Vista previa del reporte PDF" />
          <p>Si el navegador no muestra el documento, usa Exportar PDF.</p>
        </section>
      )}
      {loading && <p role="status">Calculando reporte…</p>}
      {data && (
        <>
          <p>{data.basis}</p>
          <div className="finance-summary">
            <article>
              <span>Ventas netas</span>
              <strong>{money(data.summary.salesTotal)}</strong>
            </article>
            <article>
              <span>Compras recibidas vigentes</span>
              <strong>{money(data.summary.purchaseTotal)}</strong>
            </article>
            <article>
              <span>Balance de caja</span>
              <strong>{money(data.summary.balance)}</strong>
            </article>
          </div>
          <section className="panel">
            <h2>Desempeño por sucursal</h2>
            <div className="report-chart" aria-label="Gráfica de venta neta por sucursal">
              {data.byBranch.map((b) => (
                <div key={b.branchId}>
                  <span>{b.name}</span>
                  <div>
                    <i
                      style={{
                        width:
                          (b.salesTotal / Math.max(1, ...data.byBranch.map((b) => b.salesTotal))) *
                            100 +
                          '%',
                      }}
                    />
                  </div>
                  <strong>{money(b.salesTotal)}</strong>
                </div>
              ))}
            </div>
            <div
              className="catalog-table-wrap"
              role="region"
              aria-label="Desempeño por sucursal"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th>Sucursal</th>
                    <th>Ventas</th>
                    <th>Venta neta</th>
                    <th>Compras</th>
                    <th>Ingresos</th>
                    <th>Egresos</th>
                    <th>Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byBranch.map((b) => (
                    <tr key={b.branchId}>
                      <td>{b.name}</td>
                      <td>{b.sales}</td>
                      <td>{money(b.salesTotal)}</td>
                      <td>{money(b.purchaseTotal)}</td>
                      <td>{money(b.income)}</td>
                      <td>{money(b.expense)}</td>
                      <td>{money(b.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel">
            <h2>Productos y variantes vendidos</h2>
            <p>
              Hasta 25 artículos con mayor venta neta. Excluye cantidades devueltas y documentos
              cancelados.
            </p>
            <div
              className="catalog-table-wrap"
              role="region"
              aria-label="Productos vendidos"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th>SKU histórico</th>
                    <th>Artículo</th>
                    <th>Pares netos</th>
                    <th>Venta neta</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topProducts.map((p) => (
                    <tr key={p.variantId ?? p.productId}>
                      <td>{p.sku}</td>
                      <td>{p.label}</td>
                      <td>{p.quantity}</td>
                      <td>{money(p.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data.topProducts.length && <p>No hay ventas vigentes en el intervalo.</p>}
          </section>
          <section className="panel">
            <h2>Inventario actual</h2>
            <p>
              {data.inventory.inventoryUnits} unidades · {data.inventory.variants} variantes activas
              · {data.inventory.lowStock} alertas por sucursal
            </p>
            <div
              className="catalog-table-wrap"
              role="region"
              aria-label="Alertas de stock"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Artículo y sucursal</th>
                    <th>Existencia</th>
                    <th>Mínimo</th>
                  </tr>
                </thead>
                <tbody>
                  {data.inventory.alerts.map((a) => (
                    <tr key={a.id}>
                      <td>{a.sku}</td>
                      <td>{a.name}</td>
                      <td>{a.quantity}</td>
                      <td>{a.minStock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.inventory.truncated && <p>Se muestran las primeras 100 alertas.</p>}
          </section>
          <section className="panel">
            <h2>Movimientos recientes</h2>
            <p>
              Hasta 50 ventas y 50 compras. Los totales superiores consideran todos los documentos
              del filtro.
            </p>
            <div
              className="catalog-table-wrap"
              role="region"
              aria-label="Documentos recientes"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th>Tipo</th>
                    <th>Fecha</th>
                    <th>Documento</th>
                    <th>Importe original</th>
                    <th>Neto vigente</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sales.map((s) => (
                    <tr key={s._id}>
                      <td>Venta</td>
                      <td>{new Date(s.createdAt).toLocaleDateString('es-MX')}</td>
                      <td>{s._id}</td>
                      <td>{money(s.total)}</td>
                      <td>
                        {money(s.status === 'cancelled' ? 0 : s.total - (s.refundedTotal ?? 0))}
                      </td>
                      <td>{s.status}</td>
                    </tr>
                  ))}
                  {data.purchases.map((p) => (
                    <tr key={p._id}>
                      <td>Compra</td>
                      <td>{new Date(p.createdAt).toLocaleDateString('es-MX')}</td>
                      <td>{p._id}</td>
                      <td>{money(p.total)}</td>
                      <td>{money(p.status === 'cancelled' ? 0 : p.total)}</td>
                      <td>{p.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
