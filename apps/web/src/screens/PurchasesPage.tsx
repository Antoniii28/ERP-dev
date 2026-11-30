import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../auth/WorkspaceContext';
import {
  Alert,
  Drawer,
  Empty,
  Icon,
  NoAccess,
  PageHead,
  SearchInput,
  SkeletonRows,
  StatusBadge,
  dateShort,
  dateTime,
  errorText,
  folio,
  money,
  pairs,
  useDebounced,
  useToast,
} from '../components/ui';
import type { StockItem } from './PosPage';
import { TradeDetail, refId, refName, type TradeDoc } from './SalesPage';

type Order = {
  _id: string;
  createdAt: string;
  status: string;
  total: number;
  note?: string;
  branchId?: string;
  supplierId: { name: string } | null;
  items: Array<{ sku: string; label: string; quantity: number; receivedQuantity: number; unitCost: number }>;
};

export const PurchasesPage = () => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const read = ws.can('purchases.read'),
    create = ws.can('purchases.create'),
    receive = ws.can('purchases.receive');
  const tab = location.pathname === '/purchase-orders' ? 'orders' : 'received';
  const [orders, setOrders] = useState<Order[]>([]);
  const [purchases, setPurchases] = useState<TradeDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [composer, setComposer] = useState<null | 'received' | 'order'>(
    params.get('nuevo') === 'orden' ? 'order' : params.get('nuevo') === 'recepcion' ? 'received' : null,
  );
  const [handling, setHandling] = useState<{ order: Order; action: 'receive' | 'cancel' } | null>(null);
  const [detail, setDetail] = useState<TradeDoc | null>(null);
  const [created, setCreated] = useState<{ id: string; message: string } | null>(null);
  const [orderFilter, setOrderFilter] = useState<'open' | 'all'>('open');

  const load = useCallback(async () => {
    if (!ws.companyId) return;
    setLoading(true);
    setError('');
    try {
      const branches = ws.branchId ? ws.branches.filter((b) => b._id === ws.branchId) : ws.branches;
      const [orderLists, docs] = await Promise.all([
        Promise.all(
          branches.map((b) =>
            api<{ items: Order[] }>('/purchase-orders?' + new URLSearchParams({ companyId: ws.companyId, branchId: b._id, page: '1', limit: '100' })).then((r) =>
              r.items.map((o) => ({ ...o, branchId: b._id })),
            ),
          ),
        ),
        read ? api<TradeDoc[]>('/purchases?companyId=' + ws.companyId) : Promise.resolve([]),
      ]);
      setOrders(orderLists.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      setPurchases(docs.filter((d) => !ws.branchId || refId(d.branchId) === ws.branchId));
    } catch (e) {
      setError(errorText(e, 'No se pudieron cargar las compras.'));
    } finally {
      setLoading(false);
    }
  }, [api, ws.companyId, ws.branchId, ws.branches, read]);
  useEffect(() => {
    if (ws.ready) void load();
  }, [load, ws.ready]);

  const openOrders = orders.filter((o) => o.status === 'ordered' || o.status === 'partial');
  const shownOrders = orderFilter === 'open' ? openOrders : orders;
  const branchName = (id?: string) => ws.branches.find((b) => b._id === id)?.name ?? '';

  if (!read && !create && !receive) return <NoAccess title="Compras" />;
  return (
    <div className="page">
      <PageHead
        title="Compras"
        description="Pedidos a proveedores y entradas de mercancía. Solo lo recibido afecta existencias y egresos."
        actions={
          create && (
            <>
              <button className="btn" onClick={() => setComposer('order')}>
                <Icon name="plus" /> Nueva orden
              </button>
              <button className="btn btn--primary" onClick={() => setComposer('received')}>
                <Icon name="inbox" /> Registrar compra recibida
              </button>
            </>
          )
        }
      />
      {created && (
        <Alert
          tone="success"
          action={
            <button className="btn btn--ghost btn--icon btn--sm" aria-label="Descartar" onClick={() => setCreated(null)}>
              <Icon name="x" />
            </button>
          }
        >
          <span data-document-id={created.id}>
            {created.message} Folio <span className="mono">#{folio(created.id)}</span>
          </span>
        </Alert>
      )}
      {error && <Alert tone="error" action={<button className="btn btn--sm" onClick={() => void load()}>Reintentar</button>}>{error}</Alert>}
      <div className="card">
        <div className="card__head" style={{ paddingBottom: 0, borderBottom: 0, flexWrap: 'wrap' }}>
          <div className="tabs" role="tablist" style={{ borderBottom: 0, flex: 1 }}>
            <button role="tab" aria-selected={tab === 'orders'} onClick={() => navigate('/purchase-orders')}>
              Órdenes por recibir <span className="tab-count">{openOrders.length}</span>
            </button>
            {read && (
              <button role="tab" aria-selected={tab === 'received'} onClick={() => navigate('/purchases')}>
                Compras recibidas <span className="tab-count">{purchases.length}</span>
              </button>
            )}
          </div>
          {tab === 'orders' && (
            <div className="seg" role="group" aria-label="Mostrar órdenes" style={{ marginBottom: 6 }}>
              <button aria-pressed={orderFilter === 'open'} onClick={() => setOrderFilter('open')}>Pendientes</button>
              <button aria-pressed={orderFilter === 'all'} onClick={() => setOrderFilter('all')}>Todas</button>
            </div>
          )}
        </div>
        {loading && !orders.length && !purchases.length ? (
          <SkeletonRows rows={6} />
        ) : tab === 'orders' ? (
          shownOrders.length ? (
            <div className="table-wrap" role="region" aria-label="Órdenes registradas" tabIndex={0} style={{ borderTop: '1px solid var(--border)' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Orden</th>
                    <th>Fecha</th>
                    <th>Sucursal</th>
                    <th>Proveedor</th>
                    <th>Recibido</th>
                    <th className="num">Total</th>
                    <th>Estado</th>
                    <th className="actions"><span className="sr-only">Acciones</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shownOrders.map((o) => {
                    const asked = o.items.reduce((s, i) => s + i.quantity, 0);
                    const got = o.items.reduce((s, i) => s + i.receivedQuantity, 0);
                    const open = o.status === 'ordered' || o.status === 'partial';
                    return (
                      <tr key={o._id}>
                        <td className="table__primary mono" title={o._id}>
                          #{folio(o._id)}
                          <span className="sr-only"> {o._id}</span>
                        </td>
                        <td className="nowrap">{dateShort(o.createdAt)}</td>
                        <td>{branchName(o.branchId)}</td>
                        <td>{o.supplierId?.name ?? <span className="muted">Sin proveedor</span>}</td>
                        <td style={{ minWidth: 120 }}>
                          <span className="small">
                            {got} de {pairs(asked)}
                          </span>
                          <div className="bar-list__track" style={{ marginTop: 3 }} aria-hidden="true">
                            <div className="bar-list__fill" style={{ width: (asked ? (got / asked) * 100 : 0) + '%' }} />
                          </div>
                        </td>
                        <td className="num">{money(o.total)}</td>
                        <td>
                          <StatusBadge status={o.status} />
                        </td>
                        <td className="actions">
                          {open && receive && (
                            <button className="btn btn--sm btn--primary" onClick={() => setHandling({ order: o, action: 'receive' })} aria-label={'Recibir ' + o._id}>
                              Recibir
                            </button>
                          )}
                          {open && ws.can('purchases.cancel') && (
                            <button className="btn btn--sm btn--ghost" onClick={() => setHandling({ order: o, action: 'cancel' })} aria-label={'Cerrar ' + o._id} title="Cerrar el pendiente sin recibir">
                              Cerrar
                            </button>
                          )}
                          {!open && (
                            <button className="btn btn--sm btn--ghost" onClick={() => setHandling({ order: o, action: 'receive' })} aria-label={'Ver ' + o._id}>
                              Ver
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              icon="truck"
              title={orderFilter === 'open' ? 'No hay órdenes pendientes de recibir' : 'Sin órdenes registradas'}
              action={create && <button className="btn" onClick={() => setComposer('order')}><Icon name="plus" /> Nueva orden</button>}
            />
          )
        ) : purchases.length ? (
          <div className="table-wrap" role="region" aria-label="Historial comercial" tabIndex={0} style={{ borderTop: '1px solid var(--border)' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Folio</th>
                  <th>Fecha</th>
                  <th>Sucursal</th>
                  <th>Proveedor</th>
                  <th className="num">Pares</th>
                  <th className="num">Total</th>
                  <th>Estado</th>
                  <th className="actions"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((d) => (
                  <tr key={d._id} className="is-clickable" onClick={() => setDetail(d)}>
                    <td className="table__primary mono">
                      #{folio(d._id)}
                      <span className="sr-only"> {d._id}</span>
                    </td>
                    <td className="nowrap">{dateTime(d.createdAt)}</td>
                    <td>{refName(d.branchId)}</td>
                    <td>{refName(d.supplierId) || <span className="muted">Sin proveedor</span>}</td>
                    <td className="num">{d.items.reduce((a, i) => a + i.quantity, 0)}</td>
                    <td className="num strong">{money(d.total)}</td>
                    <td>
                      <StatusBadge status={d.status === 'completed' ? 'received' : d.status} />
                    </td>
                    <td className="actions">
                      <button className="btn btn--sm btn--ghost" aria-label={'Ver compra ' + d._id} onClick={(e) => { e.stopPropagation(); setDetail(d); }}>
                        Ver <Icon name="chevronRight" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon="inbox" title="Sin compras recibidas" />
        )}
      </div>
      {composer && (
        <PurchaseComposer
          initialMode={composer}
          onClose={() => {
            setComposer(null);
            if (params.get('nuevo')) setParams({}, { replace: true });
          }}
          onCreated={async (id, mode) => {
            setComposer(null);
            if (params.get('nuevo')) setParams({}, { replace: true });
            const message = mode === 'order' ? 'Orden creada. No se modificaron existencias ni finanzas.' : 'Compra recibida con inventario y finanzas.';
            setCreated({ id, message });
            navigate(mode === 'order' ? '/purchase-orders' : '/purchases');
            await load();
          }}
        />
      )}
      {handling && (
        <OrderDrawer
          order={handling.order}
          action={handling.action}
          branchName={branchName(handling.order.branchId)}
          onClose={() => setHandling(null)}
          onDone={async (message) => {
            setHandling(null);
            toast(message);
            await load();
          }}
        />
      )}
      {detail && (
        <TradeDetail
          kind="purchase"
          doc={detail}
          onClose={() => setDetail(null)}
          onChanged={async (message) => {
            toast(message);
            setDetail(null);
            await load();
          }}
        />
      )}
    </div>
  );
};

const OrderDrawer = ({
  order,
  action,
  branchName,
  onClose,
  onDone,
}: {
  order: Order;
  action: 'receive' | 'cancel';
  branchName: string;
  onClose: () => void;
  onDone: (message: string) => Promise<void>;
}) => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const open = order.status === 'ordered' || order.status === 'partial';
  const [mode, setMode] = useState<'receive' | 'cancel'>(action);
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const key = useRef<{ payload: string; key: string } | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const lines = Object.entries(counts)
      .filter(([, v]) => Number(v) > 0)
      .map(([i, v]) => ({ line: Number(i), quantity: Number(v) }));
    if (mode === 'receive' && !lines.length) {
      setError('Indica al menos una cantidad recibida.');
      return;
    }
    const payload = { companyId: ws.companyId, reason, ...(mode === 'receive' ? { lines } : {}) };
    const signature = JSON.stringify({ id: order._id, mode, ...payload });
    if (key.current?.payload !== signature) key.current = { payload: signature, key: crypto.randomUUID() };
    setSaving(true);
    setError('');
    try {
      await api('/purchase-orders/' + order._id + '/' + mode, { method: 'POST', body: JSON.stringify({ ...payload, idempotencyKey: key.current.key }) });
      await onDone(mode === 'receive' ? 'Recepción registrada en inventario, compras y finanzas.' : 'Pendiente cancelado. Las recepciones anteriores se conservan.');
    } catch (err) {
      setError(errorText(err, 'No se pudo guardar la operación.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Drawer
      wide
      title={'Orden #' + folio(order._id)}
      subtitle={dateTime(order.createdAt) + ' · ' + branchName + ' · ' + (order.supplierId?.name ?? 'Sin proveedor')}
      onClose={onClose}
    >
      <div className="row row--between">
        <StatusBadge status={order.status} />
        {open && ws.can('purchases.receive') && ws.can('purchases.cancel') && (
          <div className="seg" role="group" aria-label="Acción">
            <button aria-pressed={mode === 'receive'} onClick={() => setMode('receive')}>Recibir mercancía</button>
            <button aria-pressed={mode === 'cancel'} onClick={() => setMode('cancel')}>Cerrar pendiente</button>
          </div>
        )}
      </div>
      {order.note && <p className="small text-2">Nota: {order.note}</p>}
      <form className="stack" onSubmit={(e) => void submit(e)}>
        <div className="card">
          <div className="table-wrap">
            <table className="table table--compact">
              <thead>
                <tr>
                  <th>Artículo</th>
                  <th className="num">Pedido</th>
                  <th className="num">Recibido</th>
                  <th className="num">Costo</th>
                  {open && mode === 'receive' && <th className="num">Recibir ahora</th>}
                </tr>
              </thead>
              <tbody>
                {order.items.map((l, i) => {
                  const pending = l.quantity - l.receivedQuantity;
                  return (
                    <tr key={i}>
                      <td>
                        <span className="table__primary">{l.label}</span>
                        <span className="table__sub mono">{l.sku}</span>
                      </td>
                      <td className="num">{l.quantity}</td>
                      <td className="num">{l.receivedQuantity}</td>
                      <td className="num">{money(l.unitCost)}</td>
                      {open && mode === 'receive' && (
                        <td className="num" style={{ width: 120 }}>
                          <input
                            aria-label={'Recibir ' + l.sku}
                            type="number"
                            min={0}
                            max={pending}
                            step={1}
                            disabled={!pending || saving}
                            value={counts[i] ?? ''}
                            placeholder={pending ? 'máx. ' + pending : '—'}
                            onChange={(e) => setCounts((c) => ({ ...c, [i]: e.target.value }))}
                            style={{ height: 30, textAlign: 'right' }}
                          />
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        {open && mode === 'receive' && (
          <div>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => setCounts(Object.fromEntries(order.items.map((l, i) => [i, String(l.quantity - l.receivedQuantity)])))}
            >
              <Icon name="check" /> Recibir todo lo pendiente
            </button>
          </div>
        )}
        {open ? (
          <>
            {mode === 'cancel' && (
              <Alert tone="warning">Se cancela solo lo no recibido. Las recepciones anteriores conservan su inventario y egreso.</Alert>
            )}
            <label className="field">
              Motivo o referencia de entrega
              <input required minLength={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. remisión 1234 del proveedor" />
            </label>
            {error && <Alert tone="error">{error}</Alert>}
            <div className="form-actions">
              <button type="button" className="btn" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className={'btn ' + (mode === 'cancel' ? 'btn--danger-solid' : 'btn--primary')} disabled={saving}>
                {saving ? 'Guardando…' : mode === 'receive' ? 'Confirmar recepción' : 'Confirmar cierre del pendiente'}
              </button>
            </div>
          </>
        ) : (
          <div className="totals">
            <div className="totals__row totals__grand">
              <span>Total</span>
              <span>{money(order.total)}</span>
            </div>
          </div>
        )}
      </form>
    </Drawer>
  );
};

type Line = { item: StockItem; quantity: number; unitCost: number };
const PurchaseComposer = ({
  initialMode,
  onClose,
  onCreated,
}: {
  initialMode: 'received' | 'order';
  onClose: () => void;
  onCreated: (id: string, mode: 'received' | 'order') => Promise<void>;
}) => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const [mode, setMode] = useState(initialMode);
  const [branch, setBranch] = useState(ws.branchId || (ws.branches.length === 1 ? ws.branches[0]!._id : ''));
  const [supplier, setSupplier] = useState('');
  const [note, setNote] = useState('');
  const [q, setQ] = useState('');
  const query = useDebounced(q, 250);
  const [results, setResults] = useState<StockItem[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const key = useRef<{ payload: string; key: string } | null>(null);
  useEffect(() => {
    if (!branch || !ws.companyId) return;
    let active = true;
    api<{ items: StockItem[] }>('/stock/balances?' + new URLSearchParams({ companyId: ws.companyId, branchId: branch, q: query, page: '1', limit: '25' }))
      .then((r) => active && setResults(r.items.filter((i) => i.isActive)))
      .catch((e) => active && setError(errorText(e, 'No se pudieron buscar artículos.')));
    return () => {
      active = false;
    };
  }, [api, branch, query, ws.companyId]);
  useEffect(() => {
    if (!branch && (ws.branchId || ws.branches.length === 1)) setBranch(ws.branchId || ws.branches[0]!._id);
  }, [branch, ws.branchId, ws.branches]);
  useEffect(() => {
    setLines([]);
    key.current = null;
  }, [branch]);
  const id = (i: StockItem) => i.variantId ?? i.productId;
  const add = (item: StockItem) =>
    setLines((ls) =>
      ls.some((l) => id(l.item) === id(item))
        ? ls.map((l) => (id(l.item) === id(item) ? { ...l, quantity: l.quantity + 1 } : l))
        : [...ls, { item, quantity: 1, unitCost: item.cost ?? 0 }],
    );
  const total = useMemo(() => lines.reduce((s, l) => s + Math.round(l.unitCost * 100) * l.quantity, 0) / 100, [lines]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || !lines.length) return;
    const payload = {
      companyId: ws.companyId,
      branchId: branch,
      supplierId: supplier,
      ...(mode === 'order' && note ? { note } : {}),
      items: lines.map((l) => ({
        ...(l.item.variantId ? { variantId: l.item.variantId } : { productId: l.item.productId }),
        quantity: l.quantity,
        unitCost: l.unitCost,
      })),
    };
    const serialized = JSON.stringify({ mode, ...payload });
    if (key.current?.payload !== serialized) key.current = { payload: serialized, key: crypto.randomUUID() };
    setSaving(true);
    setError('');
    try {
      const doc = await api<{ _id: string }>(mode === 'order' ? '/purchase-orders' : '/purchases', {
        method: 'POST',
        body: JSON.stringify({ ...payload, idempotencyKey: key.current.key }),
      });
      await onCreated(doc._id, mode);
    } catch (err) {
      setError(errorText(err, 'No se pudo registrar la compra.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Drawer
      wide
      title={mode === 'order' ? 'Nueva orden de compra' : 'Registrar compra recibida'}
      subtitle={mode === 'order' ? 'No modifica existencias ni egresos hasta recibir.' : 'Da entrada a la mercancía y registra el egreso completo.'}
      onClose={onClose}
    >
      <form className="stack" onSubmit={(e) => void submit(e)} aria-label="Compra">
        <div className="seg" role="group" aria-label="Modalidad de compra" style={{ width: '100%' }}>
          <button type="button" style={{ flex: 1 }} aria-pressed={mode === 'received'} onClick={() => setMode('received')}>
            Mercancía recibida
          </button>
          <button type="button" style={{ flex: 1 }} aria-pressed={mode === 'order'} onClick={() => setMode('order')}>
            Orden sin recibir
          </button>
        </div>
        <div className="form-grid form-grid--2">
          <label className="field">
            <span>Sucursal que recibe<span className="field__req" aria-hidden="true" /></span>
            <select aria-label="Sucursal" required value={branch} onChange={(e) => setBranch(e.target.value)}>
              <option value="">Selecciona sucursal</option>
              {ws.branches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Proveedor
            <select value={supplier} onChange={(e) => setSupplier(e.target.value)}>
              <option value="">Sin asignar</option>
              {ws.suppliers.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {branch && (
          <div className="card">
            <div className="card__head">
              <SearchInput value={q} onChange={setQ} label="Buscar artículo para la compra" placeholder="Buscar SKU, modelo o código…" />
            </div>
            <div className="table-wrap" style={{ maxHeight: 220 }}>
              <table className="table table--compact">
                <tbody>
                  {results.map((r) => (
                    <tr key={id(r)}>
                      <td>
                        <span className="table__primary">{r.productName ?? r.label}</span>
                        <span className="table__sub">
                          {r.size ? 'Talla ' + r.size + ' · ' + r.color + ' · ' : ''}
                          <span className="mono">{r.sku}</span>
                        </span>
                      </td>
                      <td className="num muted small">{r.quantity} en sucursal</td>
                      <td className="actions">
                        <button type="button" className="btn btn--sm" onClick={() => add(r)} aria-label={'Agregar ' + r.sku}>
                          <Icon name="plus" /> Agregar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!results.length && <Empty compact icon="search" title="Sin artículos que coincidan" />}
            </div>
          </div>
        )}
        <div className="card">
          <div className="card__head" style={{ minHeight: 40 }}>
            <h3>{mode === 'order' ? 'Artículos a pedir' : 'Artículos recibidos'}</h3>
            <span className="muted small">{pairs(lines.reduce((s, l) => s + l.quantity, 0))}</span>
          </div>
          {lines.length ? (
            <div className="table-wrap">
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th>Artículo</th>
                    <th className="num">Cantidad</th>
                    <th className="num">Costo unitario</th>
                    <th className="num">Importe</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={id(l.item)}>
                      <td>
                        <span className="table__primary">{l.item.productName ?? l.item.label}</span>
                        <span className="table__sub mono">{l.item.sku}</span>
                      </td>
                      <td className="num" style={{ width: 96 }}>
                        <input
                          aria-label={'Cantidad ' + l.item.sku}
                          type="number"
                          min={1}
                          max={1000000}
                          step={1}
                          required
                          value={l.quantity}
                          onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) } : x)))}
                          style={{ height: 30, textAlign: 'right' }}
                        />
                      </td>
                      <td className="num" style={{ width: 120 }}>
                        <input
                          aria-label={'Costo ' + l.item.sku}
                          type="number"
                          min={0}
                          step="0.01"
                          required
                          value={l.unitCost}
                          onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, unitCost: Number(e.target.value) } : x)))}
                          style={{ height: 30, textAlign: 'right' }}
                        />
                      </td>
                      <td className="num">{money(l.unitCost * l.quantity)}</td>
                      <td className="actions">
                        <button type="button" className="btn btn--ghost btn--icon btn--sm" aria-label={'Quitar ' + l.item.sku} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                          <Icon name="x" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty compact icon="cart" title="Agrega artículos desde la búsqueda" />
          )}
        </div>
        {mode === 'order' && (
          <label className="field">
            Nota para la orden
            <input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej. entrega estimada el viernes" />
          </label>
        )}
        <div className="totals">
          <div className="totals__row totals__grand">
            <span>Total {mode === 'order' ? 'de la orden' : 'del egreso'}</span>
            <span>{money(total)}</span>
          </div>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving || !lines.length || !branch}>
            {saving ? 'Registrando…' : mode === 'order' ? 'Crear orden' : 'Registrar recepción'}
          </button>
        </div>
      </form>
    </Drawer>
  );
};
