import { StatusBadge } from '../components/WorkspaceFeedback';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
type Choice = { _id: string; name: string; companyId?: string };
type Order = {
  _id: string;
  createdAt: string;
  status: string;
  total: number;
  note: string;
  supplierId: { name: string } | null;
  items: Array<{
    sku: string;
    label: string;
    quantity: number;
    receivedQuantity: number;
    unitCost: number;
  }>;
};
export const PurchaseOrdersPage = () => {
  const { api, user } = useAuth();
  const permissions = user?.roles.flatMap((r) => r.permissions) ?? [];
  const can = (p: string) => permissions.includes('*') || permissions.includes(p);
  const receive = can('purchases.receive'),
    cancel = can('purchases.cancel'),
    create = can('purchases.create');
  const enabled = can('purchases.read') || receive || create;
  const [companies, setCompanies] = useState<Choice[]>([]),
    [branches, setBranches] = useState<Choice[]>([]),
    [company, setCompany] = useState(user?.companyId ?? ''),
    [branch, setBranch] = useState('');
  const [orders, setOrders] = useState<Order[]>([]),
    [page, setPage] = useState(1),
    [total, setTotal] = useState(0),
    [selected, setSelected] = useState<Order | null>(null);
  const [counts, setCounts] = useState<Record<number, string>>({}),
    [reason, setReason] = useState(''),
    [action, setAction] = useState<'receive' | 'cancel' | 'view'>('receive');
  const [loading, setLoading] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(''),
    [success, setSuccess] = useState('');
  const key = useRef<{ payload: string; key: string } | null>(null),
    generation = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    api<{ companies: Choice[]; branches: Choice[] }>('/operations/lookups')
      .then((data) => {
        if (active) {
          setCompanies(data.companies);
          setBranches(data.branches);
        }
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : 'No se pudieron cargar las sucursales');
      });
    return () => {
      active = false;
    };
  }, [api, enabled]);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setOrders([]);
    if (!company || !branch) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const query = new URLSearchParams({
        companyId: company,
        branchId: branch,
        page: String(page),
        limit: '25',
      });
      const result = await api<{ items: Order[]; total: number }>('/purchase-orders?' + query);
      if (current === generation.current) {
        setOrders(result.items);
        setTotal(result.total);
      }
    } catch (e) {
      if (current === generation.current)
        setError(e instanceof Error ? e.message : 'No se pudieron consultar las órdenes');
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [api, company, branch, page]);
  useEffect(() => {
    if (enabled) void load();
  }, [load, enabled]);
  const reset = () => {
    setSelected(null);
    setCounts({});
    setReason('');
    key.current = null;
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || saving || action === 'view') return;
    const lines = Object.entries(counts)
      .filter(([, value]) => Number(value) > 0)
      .map(([index, value]) => ({ line: Number(index), quantity: Number(value) }));
    if (action === 'receive' && !lines.length) {
      setError('Indica al menos una cantidad recibida');
      return;
    }
    const payload = { companyId: company, reason, ...(action === 'receive' ? { lines } : {}) };
    const signature = JSON.stringify({ id: selected._id, action, ...payload });
    if (key.current?.payload !== signature)
      key.current = { payload: signature, key: crypto.randomUUID() };
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await api('/purchase-orders/' + selected._id + '/' + action, {
        method: 'POST',
        body: JSON.stringify({ ...payload, idempotencyKey: key.current.key }),
      });
      reset();
      setSuccess(
        action === 'receive'
          ? 'Recepción registrada en inventario, compras y finanzas.'
          : 'Pendiente cancelado. Las recepciones anteriores se conservan.',
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la operación');
    } finally {
      setSaving(false);
    }
  };
  if (!enabled)
    return (
      <section>
        <h1>Órdenes de compra</h1>
        <p>No tienes permisos para este módulo.</p>
      </section>
    );
  return (
    <div className="catalog-page">
      <header className="page-heading">
        <div>
          <h1>Órdenes de compra</h1>
          <p>Solo la mercancía recibida afecta existencias y egresos.</p>
        </div>
        {create && <Link to="/pos">Crear orden desde el carrito</Link>}
      </header>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="form-success">
          {success}
        </p>
      )}
      <section className="panel">
        <div className="form-grid">
          <label>
            Empresa
            <select
              disabled={saving}
              value={company}
              onChange={(e) => {
                setCompany(e.target.value);
                setBranch('');
                setPage(1);
                reset();
              }}
            >
              <option value="">Selecciona empresa</option>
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
              disabled={saving || !company}
              value={branch}
              onChange={(e) => {
                setBranch(e.target.value);
                setPage(1);
                reset();
              }}
            >
              <option value="">Selecciona sucursal</option>
              {branches
                .filter((b) => b.companyId === company)
                .map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <button disabled={loading || !branch || saving} onClick={() => void load()}>
          Actualizar órdenes
        </button>
      </section>
      {loading && <p role="status">Cargando órdenes…</p>}
      {selected && (
        <section className="panel">
          <h2>
            {action === 'view'
              ? 'Detalle de la orden'
              : action === 'receive'
                ? 'Recibir mercancía'
                : 'Cancelar cantidades pendientes'}
          </h2>
          <p>{selected._id}</p>
          <form onSubmit={(e) => void submit(e)}>
            <div
              className="catalog-table-wrap"
              role="region"
              aria-label="Líneas de la orden"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th>Artículo</th>
                    <th>Pedido</th>
                    <th>Recibido</th>
                    <th>Costo</th>
                    <th>Recibir ahora</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.items.map((line, index) => (
                    <tr key={index}>
                      <td>
                        {line.sku} · {line.label}
                      </td>
                      <td>{line.quantity}</td>
                      <td>{line.receivedQuantity}</td>
                      <td>$ {line.unitCost.toFixed(2)}</td>
                      <td>
                        {action === 'receive' && line.receivedQuantity < line.quantity ? (
                          <input
                            aria-label={'Recibir ' + line.sku}
                            disabled={saving}
                            type="number"
                            min="0"
                            max={line.quantity - line.receivedQuantity}
                            step="1"
                            value={counts[index] ?? '0'}
                            onChange={(e) =>
                              setCounts((old) => ({ ...old, [index]: e.target.value }))
                            }
                          />
                        ) : (
                          line.quantity - line.receivedQuantity + ' pendientes'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {action !== 'view' && (
              <label>
                Motivo o referencia de entrega
                <input
                  disabled={saving}
                  required
                  minLength={3}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
            )}
            {action === 'cancel' && (
              <p>
                Se cerrará únicamente el pendiente. Para revertir mercancía recibida utiliza la
                cancelación de la compra correspondiente.
              </p>
            )}
            {action !== 'view' && (
              <button disabled={saving} type="submit">
                {action === 'receive' ? 'Confirmar recepción' : 'Confirmar cierre del pendiente'}
              </button>
            )}
            <button disabled={saving} type="button" onClick={reset}>
              Volver sin guardar
            </button>
          </form>
        </section>
      )}
      <section className="panel">
        <h2>Historial de órdenes</h2>
        <div
          className="catalog-table-wrap"
          role="region"
          aria-label="Órdenes registradas"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th>Orden</th>
                <th>Proveedor</th>
                <th>Importe pedido</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order._id}>
                  <td>
                    {order._id}
                    <br />
                    {new Date(order.createdAt).toLocaleDateString('es-MX')}
                  </td>
                  <td>{order.supplierId?.name ?? 'Sin asignar'}</td>
                  <td>$ {order.total.toFixed(2)}</td>
                  <td>
                    <StatusBadge status={order.status} />
                  </td>
                  <td>
                    <button
                      disabled={saving}
                      onClick={() => {
                        reset();
                        setSelected(order);
                        setAction('view');
                      }}
                    >
                      Ver orden {order._id}
                    </button>
                    {['ordered', 'partial'].includes(order.status) && (
                      <>
                        {receive && (
                          <button
                            disabled={saving}
                            onClick={() => {
                              reset();
                              setSelected(order);
                              setAction('receive');
                            }}
                          >
                            Recibir {order._id}
                          </button>
                        )}
                        {cancel && (
                          <button
                            disabled={saving}
                            onClick={() => {
                              reset();
                              setSelected(order);
                              setAction('cancel');
                            }}
                          >
                            Cerrar {order._id}
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!orders.length && !loading && (
          <p>{branch ? 'No hay órdenes registradas' : 'Selecciona una sucursal'}</p>
        )}
        <button disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
          Anterior
        </button>
        <span> Página {page} </span>
        <button disabled={page * 25 >= total || loading} onClick={() => setPage((p) => p + 1)}>
          Siguiente
        </button>
      </section>
    </div>
  );
};
