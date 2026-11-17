import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
type Choice = { _id: string; name: string };
type Branch = Choice & { companyId: string };
type Balance = {
  productId: string;
  variantId?: string;
  sku: string;
  label: string;
  quantity: number;
  minStock: number;
  isActive: boolean;
};
type Movement = {
  _id: string;
  sku: string;
  type: string;
  quantity: number;
  before: number;
  after: number;
  reason: string;
  createdAt: string;
  actorId: { username: string } | null;
};
type Page<T> = { items: T[]; total: number; page: number; limit: number };
export const StockPage = () => {
  const { api, user } = useAuth();
  const permissions = user?.roles.flatMap((r) => r.permissions) ?? [];
  const can = (p: string) => permissions.includes('*') || permissions.includes(p);
  const read = can('inventory.read'),
    update = can('inventory.update'),
    transfer = can('inventory.transfer');
  const enabled = read || update || transfer;
  const [companies, setCompanies] = useState<Choice[]>([]),
    [branches, setBranches] = useState<Branch[]>([]);
  const [company, setCompany] = useState(user?.companyId ?? ''),
    [branch, setBranch] = useState('');
  const [q, setQ] = useState(''),
    [page, setPage] = useState(1),
    [data, setData] = useState<Page<Balance>>({ items: [], total: 0, page: 1, limit: 25 });
  const [movements, setMovements] = useState<Page<Movement>>({
      items: [],
      total: 0,
      page: 1,
      limit: 25,
    }),
    [movementPage, setMovementPage] = useState(1);
  const [selected, setSelected] = useState<Balance | null>(null),
    [mode, setMode] = useState('delta'),
    [quantity, setQuantity] = useState(''),
    [reason, setReason] = useState(''),
    [destination, setDestination] = useState('');
  const [error, setError] = useState(''),
    [success, setSuccess] = useState(''),
    [loading, setLoading] = useState(false),
    [saving, setSaving] = useState(false);
  const key = useRef<string | null>(null),
    generation = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    api<{ companies: Choice[]; branches: Branch[] }>('/operations/lookups')
      .then((result) => {
        if (active) {
          setCompanies(result.companies);
          setBranches(result.branches);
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
    if (!company || !branch) {
      setLoading(false);
      setData({ items: [], total: 0, page: 1, limit: 25 });
      setMovements({ items: [], total: 0, page: 1, limit: 25 });
      return;
    }
    setLoading(true);
    setData({ items: [], total: 0, page, limit: 25 });
    setMovements({ items: [], total: 0, page: movementPage, limit: 25 });
    setError('');
    try {
      const query = new URLSearchParams({
        companyId: company,
        branchId: branch,
        q,
        page: String(page),
        limit: '25',
      });
      const ledgerQuery = new URLSearchParams({
        companyId: company,
        branchId: branch,
        page: String(movementPage),
        limit: '25',
      });
      const [balances, ledger] = await Promise.all([
        api<Page<Balance>>('/stock/balances?' + query),
        read
          ? api<Page<Movement>>('/stock/movements?' + ledgerQuery)
          : Promise.resolve({ items: [], total: 0, page: 1, limit: 25 }),
      ]);
      if (current === generation.current) {
        setData(balances);
        setMovements(ledger);
      }
    } catch (e) {
      if (current === generation.current)
        setError(e instanceof Error ? e.message : 'No se pudo cargar el inventario');
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [api, company, branch, q, page, movementPage, read]);
  useEffect(() => {
    if (enabled) void load();
  }, [load, enabled]);
  const clear = () => {
    setSelected(null);
    setQuantity('');
    setReason('');
    setDestination('');
    key.current = null;
  };
  const change = () => {
    key.current = null;
    setSuccess('');
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || saving) return;
    setSaving(true);
    setError('');
    setSuccess('');
    key.current ??= crypto.randomUUID();
    const reference = selected.variantId
      ? { variantId: selected.variantId }
      : { productId: selected.productId };
    const body = {
      companyId: company,
      ...reference,
      quantity: Number(quantity),
      reason,
      idempotencyKey: key.current,
      ...(mode === 'transfer'
        ? { fromBranchId: branch, toBranchId: destination }
        : {
            branchId: branch,
            mode,
            ...(mode === 'absolute' ? { expectedQuantity: selected.quantity } : {}),
          }),
    };
    try {
      await api(mode === 'transfer' ? '/stock/transfers' : '/stock/adjustments', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      clear();
      setSuccess('Movimiento registrado y existencias actualizadas');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar el movimiento');
    } finally {
      setSaving(false);
    }
  };
  if (!enabled)
    return (
      <section className="panel">
        <h1>Inventario por sucursal</h1>
        <p>No tienes permisos para este módulo.</p>
      </section>
    );
  return (
    <div className="catalog-page">
      <header className="page-heading">
        <div>
          <h1>Inventario por sucursal</h1>
          <p>Existencias por talla y color, conteos y transferencias con trazabilidad.</p>
        </div>
      </header>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {success && <p role="status">{success}</p>}
      <section className="panel">
        <div className="form-grid">
          <label>
            Empresa
            <select
              value={company}
              disabled={saving}
              onChange={(e) => {
                setCompany(e.target.value);
                setBranch('');
                setPage(1);
                setMovementPage(1);
                clear();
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
              value={branch}
              disabled={!company || saving}
              onChange={(e) => {
                setBranch(e.target.value);
                setPage(1);
                setMovementPage(1);
                clear();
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
          <label>
            Buscar SKU, código o calzado
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>
        <button type="button" disabled={loading || !branch} onClick={() => void load()}>
          Actualizar existencias
        </button>
      </section>
      {loading && <p role="status">Cargando inventario…</p>}
      {selected && (
        <section className="panel">
          <h2>Registrar movimiento</h2>
          <p>
            {selected.sku} · {selected.label} · Existencia consultada: {selected.quantity}
          </p>
          <form className="form-grid" onSubmit={(e) => void submit(e)}>
            <label>
              Operación
              <select
                value={mode}
                disabled={saving}
                onChange={(e) => {
                  setMode(e.target.value);
                  setQuantity('');
                  change();
                }}
              >
                {update && (
                  <>
                    <option value="delta">Entrada o salida</option>
                    <option value="absolute">Conteo físico</option>
                  </>
                )}
                {transfer && <option value="transfer">Transferencia</option>}
              </select>
            </label>
            <label>
              {mode === 'delta'
                ? 'Cantidad (+ entrada / - salida)'
                : mode === 'absolute'
                  ? 'Existencia contada'
                  : 'Pares a transferir'}
              <input
                type="number"
                required
                step="1"
                min={mode === 'delta' ? undefined : mode === 'absolute' ? 0 : 1}
                max={mode === 'absolute' ? 1000000000 : 1000000}
                value={quantity}
                disabled={saving}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  change();
                }}
              />
            </label>
            {mode === 'transfer' && (
              <label>
                Sucursal destino
                <select
                  required
                  value={destination}
                  disabled={saving}
                  onChange={(e) => {
                    setDestination(e.target.value);
                    change();
                  }}
                >
                  <option value="">Selecciona destino</option>
                  {branches
                    .filter((b) => b.companyId === company && b._id !== branch)
                    .map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label>
              Motivo
              <input
                required
                minLength={3}
                maxLength={500}
                value={reason}
                disabled={saving}
                onChange={(e) => {
                  setReason(e.target.value);
                  change();
                }}
              />
            </label>
            {mode === 'absolute' && (
              <p>
                El conteo se rechazará si otra operación cambió el saldo consultado. Actualiza las
                existencias y vuelve a seleccionar el artículo.
              </p>
            )}
            <div className="form-actions">
              <button disabled={saving} type="submit">
                {saving ? 'Guardando…' : 'Registrar movimiento'}
              </button>
              <button disabled={saving} type="button" onClick={clear}>
                Cancelar
              </button>
            </div>
          </form>
        </section>
      )}
      <section className="panel">
        <h2>Existencias</h2>
        <p>
          {data.total} artículos · Los inactivos conservan su saldo. Desliza la tabla en pantallas
          pequeñas.
        </p>
        <div
          className="catalog-table-wrap"
          role="region"
          aria-label="Existencias por sucursal"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th>SKU</th>
                <th>Calzado</th>
                <th>Existencia</th>
                <th>Mínimo</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((row) => (
                <tr key={row.variantId ?? row.productId}>
                  <td>{row.sku}</td>
                  <td>{row.label}</td>
                  <td>
                    {row.quantity}
                    {row.quantity < row.minStock ? ' · Stock bajo' : ''}
                  </td>
                  <td>{row.minStock}</td>
                  <td>{row.isActive ? 'Activo' : 'Inactivo'}</td>
                  <td>
                    {(update || transfer) && row.isActive && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          clear();
                          setSelected(row);
                          setMode(update ? 'delta' : 'transfer');
                          setError('');
                          setSuccess('');
                        }}
                      >
                        Mover {row.sku}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading && !data.items.length && (
          <p>{branch ? 'Sin coincidencias' : 'Selecciona empresa y sucursal'}</p>
        )}
        <button disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
          Anterior
        </button>
        <span> Página {page} </span>
        <button disabled={page * 25 >= data.total || loading} onClick={() => setPage((p) => p + 1)}>
          Siguiente
        </button>
      </section>
      {read && (
        <section className="panel">
          <h2>Historial de movimientos</h2>
          <div
            className="catalog-table-wrap"
            role="region"
            aria-label="Historial de inventario"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>SKU</th>
                  <th>Tipo</th>
                  <th>Cambio</th>
                  <th>Antes → después</th>
                  <th>Responsable</th>
                  <th>Motivo</th>
                </tr>
              </thead>
              <tbody>
                {movements.items.map((m) => (
                  <tr key={m._id}>
                    <td>{new Date(m.createdAt).toLocaleString('es-MX')}</td>
                    <td>{m.sku}</td>
                    <td>{m.type}</td>
                    <td>{m.quantity}</td>
                    <td>
                      {m.before} → {m.after}
                    </td>
                    <td>{m.actorId?.username ?? 'Usuario no disponible'}</td>
                    <td>{m.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            disabled={movementPage <= 1 || loading}
            onClick={() => setMovementPage((p) => p - 1)}
          >
            Movimientos anteriores
          </button>
          <span> Página {movementPage} </span>
          <button
            disabled={movementPage * 25 >= movements.total || loading}
            onClick={() => setMovementPage((p) => p + 1)}
          >
            Más movimientos
          </button>
        </section>
      )}
    </div>
  );
};
