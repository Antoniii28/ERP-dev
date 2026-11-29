import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../auth/WorkspaceContext';
import {
  Alert,
  Drawer,
  Empty,
  Icon,
  NoAccess,
  PageHead,
  Pager,
  SearchInput,
  SkeletonRows,
  StatusBadge,
  dateTime,
  errorText,
  folio,
  money,
  number,
  useToast,
} from '../components/ui';

type Ref = string | { _id: string; name?: string; sku?: string } | null | undefined;
export type TradeDoc = {
  _id: string;
  createdAt: string;
  status: string;
  total: number;
  discount?: number;
  refundedTotal?: number;
  paymentMethod?: string;
  branchId: Ref;
  customerId?: Ref;
  supplierId?: Ref;
  items: Array<{
    productId: Ref;
    variantId?: string | null;
    sku?: string;
    label?: string;
    size?: string;
    color?: string;
    quantity: number;
    returnedQuantity?: number;
    unitPrice?: number;
    unitCost?: number;
    subtotal: number;
  }>;
};
export const refId = (r: Ref) => (typeof r === 'string' ? r : r?._id ?? '');
export const refName = (r: Ref) => (typeof r === 'object' && r ? r.name ?? '' : '');
const payment: Record<string, string> = { cash: 'Efectivo', card: 'Tarjeta', transfer: 'Transferencia' };
/** Fecha LOCAL AAAA-MM-DD (no UTC): después de las 18:00 en México, UTC ya es el día siguiente. */
const iso = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');

export const SalesPage = () => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const toast = useToast();
  const [docs, setDocs] = useState<TradeDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [method, setMethod] = useState('');
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 29 * 86400000)));
  const [to, setTo] = useState(() => iso(new Date()));
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<TradeDoc | null>(null);

  const load = useCallback(async () => {
    if (!ws.companyId) return;
    setLoading(true);
    setError('');
    try {
      setDocs(await api<TradeDoc[]>('/sales?companyId=' + ws.companyId));
    } catch (e) {
      setError(errorText(e, 'No se pudieron cargar las ventas.'));
    } finally {
      setLoading(false);
    }
  }, [api, ws.companyId]);
  useEffect(() => {
    if (ws.can('sales.read')) void load();
  }, [load, ws]);
  useEffect(() => setPage(1), [q, status, method, from, to, ws.branchId]);

  const filtered = useMemo(() => {
    const term = q.trim().toLocaleLowerCase();
    return docs.filter((d) => {
      const day = iso(new Date(d.createdAt)); // día local, igual que los filtros
      if (ws.branchId && refId(d.branchId) !== ws.branchId) return false;
      if (status && d.status !== status) return false;
      if (method && d.paymentMethod !== method) return false;
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (!term) return true;
      return [d._id, folio(d._id), refName(d.customerId), ...d.items.flatMap((i) => [i.sku, i.label])]
        .join(' ')
        .toLocaleLowerCase()
        .includes(term);
    });
  }, [docs, q, status, method, from, to, ws.branchId]);
  const completed = filtered.filter((d) => d.status === 'completed');
  const net = completed.reduce((s, d) => s + d.total - (d.refundedTotal ?? 0), 0);
  const pairs = completed.reduce((s, d) => s + d.items.reduce((a, i) => a + i.quantity - (i.returnedQuantity ?? 0), 0), 0);
  const pageSize = 20;
  const rows = filtered.slice((page - 1) * pageSize, page * pageSize);

  if (!ws.can('sales.read')) return <NoAccess title="Ventas" />;
  return (
    <div className="page">
      <PageHead
        title="Ventas"
        description="Historial de tickets, devoluciones y cancelaciones."
        actions={
          ws.can('sales.create') && (
            <Link to="/pos" className="btn btn--primary">
              <Icon name="plus" /> Nueva venta
            </Link>
          )
        }
      />
      <section className="kpis" aria-label="Resumen del filtro">
        <div className="kpi">
          <span className="kpi__label">Ventas netas</span>
          <span className="kpi__value">{money(net)}</span>
        </div>
        <div className="kpi">
          <span className="kpi__label">Tickets completados</span>
          <span className="kpi__value">{number(completed.length)}</span>
        </div>
        <div className="kpi">
          <span className="kpi__label">Pares vendidos</span>
          <span className="kpi__value">{number(pairs)}</span>
        </div>
        <div className="kpi">
          <span className="kpi__label">Canceladas</span>
          <span className="kpi__value">{number(filtered.length - completed.length)}</span>
        </div>
      </section>
      <div className="card">
        <div className="card__head" style={{ flexWrap: 'wrap' }}>
          <div className="toolbar" style={{ flex: 1 }}>
            <SearchInput value={q} onChange={setQ} label="Buscar venta" placeholder="Folio, cliente, SKU o modelo…" />
            <label className="field" style={{ minWidth: 130 }}>
              <span className="sr-only">Desde</span>
              <input type="date" aria-label="Desde" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="field" style={{ minWidth: 130 }}>
              <span className="sr-only">Hasta</span>
              <input type="date" aria-label="Hasta" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </label>
            <select aria-label="Estado" value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 150 }}>
              <option value="">Todos los estados</option>
              <option value="completed">Completadas</option>
              <option value="cancelled">Canceladas</option>
            </select>
            <select aria-label="Forma de pago" value={method} onChange={(e) => setMethod(e.target.value)} style={{ width: 150 }}>
              <option value="">Toda forma de pago</option>
              {Object.entries(payment).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>
        {error && (
          <div style={{ padding: 12 }}>
            <Alert tone="error" action={<button className="btn btn--sm" onClick={() => void load()}>Reintentar</button>}>{error}</Alert>
          </div>
        )}
        {loading && !docs.length ? (
          <SkeletonRows rows={8} />
        ) : rows.length ? (
          <div className="table-wrap" role="region" aria-label="Historial de ventas" tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th>Folio</th>
                  <th>Fecha</th>
                  <th>Sucursal</th>
                  <th>Cliente</th>
                  <th className="num">Pares</th>
                  <th>Pago</th>
                  <th className="num">Total</th>
                  <th>Estado</th>
                  <th className="actions"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d._id} className="is-clickable" onClick={() => setOpen(d)}>
                    <td className="table__primary mono">#{folio(d._id)}</td>
                    <td className="nowrap">{dateTime(d.createdAt)}</td>
                    <td>{refName(d.branchId)}</td>
                    <td className="truncate" style={{ maxWidth: 180 }}>{refName(d.customerId) || <span className="muted">Público general</span>}</td>
                    <td className="num">{d.items.reduce((a, i) => a + i.quantity, 0)}</td>
                    <td>{payment[d.paymentMethod ?? ''] ?? '—'}</td>
                    <td className="num strong">
                      {money(d.total)}
                      {(d.refundedTotal ?? 0) > 0 && <span className="table__sub">−{money(d.refundedTotal)} devuelto</span>}
                    </td>
                    <td>
                      <StatusBadge status={d.status} />
                    </td>
                    <td className="actions">
                      <button className="btn btn--sm btn--ghost" onClick={(e) => { e.stopPropagation(); setOpen(d); }} aria-label={'Ver venta ' + d._id}>
                        Ver <Icon name="chevronRight" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon="receipt" title="No hay ventas con estos filtros">
            Amplía el rango de fechas o cambia la sucursal en la barra superior.
          </Empty>
        )}
        {filtered.length > pageSize && (
          <div className="card__foot">
            <Pager page={page} pageSize={pageSize} total={filtered.length} onPage={setPage} noun="ventas" />
          </div>
        )}
      </div>
      {open && (
        <TradeDetail
          kind="sale"
          doc={open}
          onClose={() => setOpen(null)}
          onChanged={async (message) => {
            toast(message);
            setOpen(null);
            await load();
          }}
        />
      )}
    </div>
  );
};

/** Detalle de una venta o compra con reversos (cancelación total o devolución por línea). */
export const TradeDetail = ({
  kind,
  doc,
  onClose,
  onChanged,
}: {
  kind: 'sale' | 'purchase';
  doc: TradeDoc;
  onClose: () => void;
  onChanged: (message: string) => Promise<void>;
}) => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const [action, setAction] = useState<'cancel' | 'returns' | null>(null);
  const [reason, setReason] = useState('');
  const [line, setLine] = useState(0);
  const [qty, setQty] = useState('1');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const key = useRef<{ payload: string; key: string } | null>(null);
  const canCancel = doc.status !== 'cancelled' && ws.can(kind === 'sale' ? 'sales.cancel' : 'purchases.cancel');
  const returnable = doc.items.map((l, i) => ({ l, i })).filter(({ l }) => (l.returnedQuantity ?? 0) < l.quantity);
  const canReturn = kind === 'sale' && doc.status !== 'cancelled' && ws.can('sales.return') && returnable.length > 0;
  const party = kind === 'sale' ? refName(doc.customerId) || 'Público general' : refName(doc.supplierId) || 'Sin proveedor';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!action || saving) return;
    const payload = {
      companyId: ws.companyId,
      reason,
      ...(action === 'returns' ? { returns: [{ line, quantity: Number(qty) }] } : {}),
    };
    const serialized = JSON.stringify({ id: doc._id, ...payload });
    if (key.current?.payload !== serialized) key.current = { payload: serialized, key: crypto.randomUUID() };
    setSaving(true);
    setError('');
    try {
      await api('/' + (kind === 'sale' ? 'sales' : 'purchases') + '/' + doc._id + '/' + action, {
        method: 'POST',
        body: JSON.stringify({ ...payload, idempotencyKey: key.current.key }),
      });
      await onChanged(
        action === 'returns'
          ? 'Devolución registrada. Inventario y finanzas compensados.'
          : 'Operación revertida. Se registró la compensación de inventario y finanzas.',
      );
    } catch (err) {
      setError(errorText(err, 'No se pudo completar la operación.'));
    } finally {
      setSaving(false);
    }
  };
  const max = doc.items[line] ? doc.items[line]!.quantity - (doc.items[line]!.returnedQuantity ?? 0) : 1;
  return (
    <Drawer
      title={(kind === 'sale' ? 'Venta' : 'Compra') + ' #' + folio(doc._id)}
      subtitle={dateTime(doc.createdAt) + ' · ' + refName(doc.branchId)}
      onClose={onClose}
      label={'Detalle ' + doc._id}
      footer={
        !action && (
          <>
            {canReturn && (
              <button
                className="btn"
                onClick={() => {
                  setAction('returns');
                  setLine(returnable[0]!.i);
                  setQty('1');
                  setReason('');
                }}
              >
                <Icon name="undo" /> Devolver artículos
              </button>
            )}
            {canCancel && (
              <button className="btn btn--danger" onClick={() => { setAction('cancel'); setReason(''); }} aria-label={'Cancelar ' + doc._id}>
                <Icon name="ban" /> Cancelar {kind === 'sale' ? 'venta' : 'compra'}
              </button>
            )}
            <button className="btn btn--primary" onClick={onClose}>
              Listo
            </button>
          </>
        )
      }
    >
      <div className="row row--between">
        <StatusBadge status={kind === 'purchase' && doc.status === 'completed' ? 'received' : doc.status} />
        <span className="mono small muted">{doc._id}</span>
      </div>
      <dl className="dl">
        <dt>{kind === 'sale' ? 'Cliente' : 'Proveedor'}</dt>
        <dd>{party}</dd>
        {doc.paymentMethod && (
          <>
            <dt>Forma de pago</dt>
            <dd>{payment[doc.paymentMethod] ?? doc.paymentMethod}</dd>
          </>
        )}
      </dl>
      <div className="card">
        <div className="table-wrap">
          <table className="table table--compact">
            <thead>
              <tr>
                <th>Artículo</th>
                <th className="num">Cant.</th>
                <th className="num">{kind === 'sale' ? 'Precio' : 'Costo'}</th>
                <th className="num">Importe</th>
              </tr>
            </thead>
            <tbody>
              {doc.items.map((l, i) => (
                <tr key={i}>
                  <td>
                    <span className="table__primary">{l.label ?? refName(l.productId) ?? l.sku}</span>
                    <span className="table__sub mono">{l.sku ?? (typeof l.productId === 'object' ? l.productId?.sku : '')}</span>
                    {(l.returnedQuantity ?? 0) > 0 && <span className="badge badge--info" style={{ marginTop: 2 }}>{l.returnedQuantity} devuelto(s)</span>}
                  </td>
                  <td className="num">{l.quantity}</td>
                  <td className="num">{money(l.unitPrice ?? l.unitCost ?? l.subtotal / l.quantity)}</td>
                  <td className="num">{money(l.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="totals">
        {(doc.discount ?? 0) > 0 && (
          <div className="totals__row">
            <span>Descuento</span>
            <span>−{money(doc.discount)}</span>
          </div>
        )}
        {(doc.refundedTotal ?? 0) > 0 && (
          <div className="totals__row">
            <span>Devuelto</span>
            <span>−{money(doc.refundedTotal)}</span>
          </div>
        )}
        <div className="totals__row totals__grand">
          <span>Total</span>
          <span>{money(doc.total)}</span>
        </div>
      </div>
      {action && (
        <form className="card card--pad stack" onSubmit={(e) => void submit(e)} aria-label={action === 'returns' ? 'Devolver artículos' : 'Cancelar documento'}>
          <h3>{action === 'returns' ? 'Devolver artículos' : 'Cancelar documento'}</h3>
          <p className="small text-2">
            Se conserva el documento original y se registran los movimientos compensatorios de inventario y finanzas.
            {kind === 'sale' && ' El reembolso del dinero se realiza directamente con el cliente.'}
          </p>
          {action === 'returns' && (
            <div className="form-grid form-grid--2">
              <label className="field">
                Línea a devolver
                <select value={line} onChange={(e) => { setLine(Number(e.target.value)); setQty('1'); }}>
                  {returnable.map(({ l, i }) => (
                    <option key={i} value={i}>
                      {l.sku ?? 'Línea ' + (i + 1)} · {l.quantity - (l.returnedQuantity ?? 0)} pendientes
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Cantidad a devolver
                <input type="number" required min={1} max={max} step={1} value={qty} onChange={(e) => setQty(e.target.value)} />
              </label>
            </div>
          )}
          <label className="field">
            <span>Motivo<span className="field__req" aria-hidden="true" /></span>
            <input required minLength={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. talla incorrecta, error de captura…" />
          </label>
          {error && <Alert tone="error">{error}</Alert>}
          <div className="form-actions">
            <button type="button" className="btn" onClick={() => setAction(null)} disabled={saving}>
              Volver sin guardar
            </button>
            <button type="submit" className={'btn ' + (action === 'cancel' ? 'btn--danger-solid' : 'btn--primary')} disabled={saving}>
              {saving ? 'Guardando…' : action === 'returns' ? 'Confirmar devolución' : 'Confirmar cancelación'}
            </button>
          </div>
        </form>
      )}
    </Drawer>
  );
};
