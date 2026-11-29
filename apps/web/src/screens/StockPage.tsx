import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../auth/WorkspaceContext';
import {
  Alert,
  Badge,
  Drawer,
  Empty,
  Icon,
  NoAccess,
  PageHead,
  Pager,
  SearchInput,
  SkeletonRows,
  StockPill,
  dateTime,
  errorText,
  number,
  useDebounced,
  useToast,
} from '../components/ui';
import type { StockItem } from './PosPage';
import { Photo } from '../components/PhotoManager';

type Movement = {
  _id: string;
  sku: string;
  label: string;
  type: string;
  quantity: number;
  before: number;
  after: number;
  reason: string;
  createdAt: string;
  actorId: { username: string } | null;
};
type Page<T> = { items: T[]; total: number; page: number; limit: number };
const movementLabels: Record<string, string> = {
  adjustment: 'Ajuste',
  transfer_in: 'Transferencia recibida',
  transfer_out: 'Transferencia enviada',
  purchase: 'Compra',
  sale: 'Venta',
  sale_return: 'Devolución de venta',
  sale_cancel: 'Venta cancelada',
  purchase_cancel: 'Compra cancelada',
};
type Filter = 'all' | 'low' | 'out' | 'ok';

export const StockPage = () => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const toast = useToast();
  const [params] = useSearchParams();
  const read = ws.can('inventory.read'),
    update = ws.can('inventory.update'),
    transfer = ws.can('inventory.transfer');
  const [branch, setBranch] = useState(ws.branchId);
  useEffect(() => {
    if (ws.branchId) setBranch(ws.branchId);
    else if (!branch && ws.branches.length) setBranch(ws.branches[0]!._id);
  }, [ws.branchId, ws.branches, branch]);
  const [tab, setTab] = useState<'stock' | 'ledger'>('stock');
  const [q, setQ] = useState('');
  const query = useDebounced(q, 250);
  const [filter, setFilter] = useState<Filter>(params.get('estado') === 'bajo' ? 'low' : 'all');
  const [rows, setRows] = useState<StockItem[]>([]);
  const [page, setPage] = useState(1);
  const [ledger, setLedger] = useState<Page<Movement>>({ items: [], total: 0, page: 1, limit: 25 });
  const [ledgerPage, setLedgerPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [moving, setMoving] = useState<StockItem | null>(null);
  const generation = useRef(0);

  const load = useCallback(async () => {
    if (!ws.companyId || !branch) return;
    const id = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const all: StockItem[] = [];
      for (let p = 1; p <= 10; p++) {
        const data = await api<Page<StockItem>>(
          '/stock/balances?' + new URLSearchParams({ companyId: ws.companyId, branchId: branch, q: query, page: String(p), limit: '100' }),
        );
        all.push(...data.items);
        if (p * 100 >= data.total) break;
      }
      if (id === generation.current) setRows(all);
    } catch (e) {
      if (id === generation.current) setError(errorText(e, 'No se pudo cargar el inventario.'));
    } finally {
      if (id === generation.current) setLoading(false);
    }
  }, [api, ws.companyId, branch, query]);
  const loadLedger = useCallback(async () => {
    if (!ws.companyId || !branch || !read) return;
    try {
      setLedger(
        await api<Page<Movement>>(
          '/stock/movements?' + new URLSearchParams({ companyId: ws.companyId, branchId: branch, page: String(ledgerPage), limit: '25' }),
        ),
      );
    } catch (e) {
      setError(errorText(e, 'No se pudo cargar el historial.'));
    }
  }, [api, ws.companyId, branch, ledgerPage, read]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);
  useEffect(() => setPage(1), [query, filter, branch]);

  const status = (r: StockItem): Filter => (r.quantity <= 0 ? 'out' : r.quantity <= r.minStock ? 'low' : 'ok');
  const visible = useMemo(() => rows.filter((r) => filter === 'all' || status(r) === filter || (filter === 'low' && status(r) === 'out')), [rows, filter]);
  const counts = useMemo(
    () => ({
      units: rows.reduce((s, r) => s + Math.max(0, r.quantity), 0),
      low: rows.filter((r) => r.isActive && status(r) === 'low').length,
      out: rows.filter((r) => r.isActive && status(r) === 'out').length,
    }),
    [rows],
  );
  const pageSize = 25;
  const pageRows = visible.slice((page - 1) * pageSize, page * pageSize);

  if (!read && !update && !transfer) return <NoAccess title="Existencias" />;
  const branchName = ws.branches.find((b) => b._id === branch)?.name ?? '';
  return (
    <div className="page">
      <PageHead
        title="Existencias"
        description="Pares disponibles por sucursal, ajustes, conteos y transferencias con trazabilidad."
        actions={
          <label className="row" style={{ gap: 6 }}>
            <span className="small strong text-2">Sucursal</span>
            <select aria-label="Sucursal" value={branch} onChange={(e) => setBranch(e.target.value)} style={{ width: 200 }}>
              {!branch && <option value="">Selecciona sucursal</option>}
              {ws.branches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        }
      />
      <section className="kpis" aria-label={'Resumen de ' + branchName}>
        <div className="kpi">
          <span className="kpi__label">Pares en {branchName || 'sucursal'}</span>
          <span className="kpi__value">{number(counts.units)}</span>
        </div>
        <div className="kpi">
          <span className="kpi__label">Variantes registradas</span>
          <span className="kpi__value">{number(rows.length)}</span>
        </div>
        <button className="kpi" style={{ textAlign: 'left', border: 0, borderRight: '1px solid var(--border)', background: filter === 'low' ? 'var(--warning-bg)' : 'none' }} onClick={() => { setFilter('low'); setTab('stock'); }}>
          <span className="kpi__label">En o bajo mínimo</span>
          <span className="kpi__value" style={{ color: 'var(--warning)' }}>{number(counts.low + counts.out)}</span>
          <span className="kpi__meta">Ver lista de reposición</span>
        </button>
        <button className="kpi" style={{ textAlign: 'left', border: 0, background: filter === 'out' ? 'var(--danger-bg)' : 'none' }} onClick={() => { setFilter('out'); setTab('stock'); }}>
          <span className="kpi__label">Agotadas</span>
          <span className="kpi__value" style={{ color: 'var(--danger)' }}>{number(counts.out)}</span>
          <span className="kpi__meta">Sin pares en esta sucursal</span>
        </button>
      </section>
      {error && <Alert tone="error" action={<button className="btn btn--sm" onClick={() => void load()}>Reintentar</button>}>{error}</Alert>}
      <div className="card">
        <div className="card__head" style={{ flexWrap: 'wrap', paddingBottom: 0, borderBottom: 0 }}>
          <div className="tabs" role="tablist" style={{ flex: 1, borderBottom: 0 }}>
            <button role="tab" aria-selected={tab === 'stock'} onClick={() => setTab('stock')}>
              Existencias <span className="tab-count">{rows.length}</span>
            </button>
            {read && (
              <button role="tab" aria-selected={tab === 'ledger'} onClick={() => setTab('ledger')}>
                Movimientos <span className="tab-count">{ledger.total}</span>
              </button>
            )}
          </div>
        </div>
        {tab === 'stock' ? (
          <>
            <div className="card__head" style={{ flexWrap: 'wrap' }}>
              <div className="toolbar" style={{ flex: 1 }}>
                <SearchInput value={q} onChange={setQ} label="Buscar SKU, código, modelo, talla o color" placeholder="Buscar SKU, modelo, marca o código…" />
                <div className="seg" role="group" aria-label="Estado de existencia">
                  {([
                    ['all', 'Todas'],
                    ['ok', 'Disponibles'],
                    ['low', 'Por reponer'],
                    ['out', 'Agotadas'],
                  ] as const).map(([k, label]) => (
                    <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {loading && !rows.length ? (
              <SkeletonRows rows={8} />
            ) : pageRows.length ? (
              <div className="table-wrap" role="region" aria-label="Existencias de la sucursal" tabIndex={0}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Artículo</th>
                      <th>Talla</th>
                      <th>Color</th>
                      <th className="hide-phone">SKU</th>
                      <th className="num">Existencia</th>
                      <th className="num">Mínimo</th>
                      <th>Estado</th>
                      {(update || transfer) && <th className="actions"><span className="sr-only">Acciones</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((r) => {
                      const s = status(r);
                      return (
                        <tr key={r.variantId ?? r.productId}>
                          <td>
                            <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                              <Photo src={r.imageUrl} className="thumb thumb--sm" />
                              <span style={{ minWidth: 0 }}>
                                <span className="table__primary">{r.productName ?? r.label}</span>
                                {r.brand && <span className="table__sub">{r.brand}</span>}
                              </span>
                            </div>
                          </td>
                          <td>{r.size ?? '—'}</td>
                          <td>{r.color ?? '—'}</td>
                          <td className="mono hide-phone">{r.sku}</td>
                          <td className="num">
                            <StockPill quantity={r.quantity} min={r.minStock} />
                          </td>
                          <td className="num muted">{r.minStock}</td>
                          <td>
                            {!r.isActive ? (
                              <Badge>Inactivo</Badge>
                            ) : s === 'out' ? (
                              <Badge tone="danger">Agotado</Badge>
                            ) : s === 'low' ? (
                              <Badge tone="warning">Reponer</Badge>
                            ) : (
                              <Badge tone="success">Disponible</Badge>
                            )}
                          </td>
                          {(update || transfer) && (
                            <td className="actions">
                              <button className="btn btn--sm" onClick={() => setMoving(r)} aria-label={'Mover ' + r.sku}>
                                <Icon name="transfer" /> Mover
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty icon="boxes" title={q || filter !== 'all' ? 'Nada coincide con el filtro' : 'Sin existencias registradas en esta sucursal'}>
                {filter === 'low' ? '¡Bien! No hay artículos por reponer.' : 'Registra una compra recibida para dar entrada a la mercancía.'}
              </Empty>
            )}
            {visible.length > pageSize && (
              <div className="card__foot">
                <Pager page={page} pageSize={pageSize} total={visible.length} onPage={setPage} noun="artículos" />
              </div>
            )}
          </>
        ) : (
          <>
            {ledger.items.length ? (
              <div className="table-wrap" role="region" aria-label="Historial de inventario" tabIndex={0} style={{ borderTop: '1px solid var(--border)' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Artículo</th>
                      <th>Tipo</th>
                      <th className="num">Cambio</th>
                      <th className="num">Saldo</th>
                      <th>Motivo</th>
                      <th>Usuario</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.items.map((m) => (
                      <tr key={m._id}>
                        <td className="nowrap">{dateTime(m.createdAt)}</td>
                        <td>
                          <span className="table__primary">{m.label}</span>
                          <span className="table__sub mono">{m.sku}</span>
                        </td>
                        <td>{movementLabels[m.type] ?? m.type}</td>
                        <td className="num strong" style={{ color: m.quantity < 0 ? 'var(--danger)' : 'var(--success)' }}>
                          {m.quantity > 0 ? '+' : ''}
                          {m.quantity}
                        </td>
                        <td className="num">
                          <span className="muted">{m.before} →</span> {m.after}
                        </td>
                        <td>{m.reason}</td>
                        <td className="muted">{m.actorId?.username ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty icon="history" title="Sin movimientos en esta sucursal" />
            )}
            {ledger.total > ledger.limit && (
              <div className="card__foot">
                <Pager page={ledgerPage} pageSize={ledger.limit} total={ledger.total} onPage={setLedgerPage} noun="movimientos" />
              </div>
            )}
          </>
        )}
      </div>
      {moving && (
        <MoveDrawer
          item={moving}
          branch={branch}
          canAdjust={update}
          canTransfer={transfer}
          onClose={() => setMoving(null)}
          onDone={async () => {
            setMoving(null);
            toast('Movimiento registrado y existencias actualizadas');
            await Promise.all([load(), loadLedger()]);
          }}
        />
      )}
    </div>
  );
};

const MoveDrawer = ({
  item,
  branch,
  canAdjust,
  canTransfer,
  onClose,
  onDone,
}: {
  item: StockItem;
  branch: string;
  canAdjust: boolean;
  canTransfer: boolean;
  onClose: () => void;
  onDone: () => Promise<void>;
}) => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const [mode, setMode] = useState(canAdjust ? 'delta' : 'transfer');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [destination, setDestination] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const key = useRef<string | null>(null);
  const n = Number(quantity);
  const after = mode === 'delta' ? item.quantity + n : mode === 'absolute' ? n : item.quantity - n;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    key.current ??= crypto.randomUUID();
    const reference = item.variantId ? { variantId: item.variantId } : { productId: item.productId };
    const body = {
      companyId: ws.companyId,
      ...reference,
      quantity: n,
      reason,
      idempotencyKey: key.current,
      ...(mode === 'transfer'
        ? { fromBranchId: branch, toBranchId: destination }
        : { branchId: branch, mode, ...(mode === 'absolute' ? { expectedQuantity: item.quantity } : {}) }),
    };
    try {
      await api(mode === 'transfer' ? '/stock/transfers' : '/stock/adjustments', { method: 'POST', body: JSON.stringify(body) });
      await onDone();
    } catch (e) {
      setError(errorText(e, 'No se pudo registrar el movimiento.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Drawer title="Mover existencias" subtitle={(item.productName ?? item.label) + ' · ' + item.sku} onClose={onClose}>
      <form className="stack" onSubmit={(e) => void submit(e)} aria-label="Movimiento de inventario">
        <div className="row row--between card card--pad">
          <span className="small text-2">Existencia actual</span>
          <span className="kpi__value" style={{ fontSize: 20 }}>{item.quantity}</span>
        </div>
        <div className="seg" role="group" aria-label="Tipo de movimiento" style={{ width: '100%' }}>
          {canAdjust && (
            <button type="button" style={{ flex: 1 }} aria-pressed={mode === 'delta'} onClick={() => { setMode('delta'); key.current = null; }}>
              Entrada / salida
            </button>
          )}
          {canAdjust && (
            <button type="button" style={{ flex: 1 }} aria-pressed={mode === 'absolute'} onClick={() => { setMode('absolute'); key.current = null; }}>
              Conteo físico
            </button>
          )}
          {canTransfer && (
            <button type="button" style={{ flex: 1 }} aria-pressed={mode === 'transfer'} onClick={() => { setMode('transfer'); key.current = null; }}>
              Transferir
            </button>
          )}
        </div>
        <div className="field">
          <label htmlFor="move-qty">
            {mode === 'delta' ? 'Cantidad (+ entrada / - salida)' : mode === 'absolute' ? 'Pares contados' : 'Pares a transferir'}
          </label>
          <input
            id="move-qty"
            aria-describedby="move-qty-hint"
            required
            type="number"
            step={1}
            min={mode === 'delta' ? undefined : mode === 'absolute' ? 0 : 1}
            max={mode === 'transfer' ? item.quantity : mode === 'absolute' ? 1000000000 : 1000000}
            value={quantity}
            onChange={(e) => {
              setQuantity(e.target.value);
              key.current = null;
            }}
          />
          <span className="field__hint" id="move-qty-hint">
            {mode === 'absolute'
              ? 'Escribe lo que contaste. Se rechaza si la existencia cambió mientras contabas.'
              : mode === 'delta'
                ? 'Usa números negativos para registrar salidas (merma, daño).'
                : 'Se descuenta aquí y se suma en la sucursal destino.'}
          </span>
        </div>
        {mode === 'transfer' && (
          <label className="field">
            Sucursal destino
            <select required value={destination} onChange={(e) => { setDestination(e.target.value); key.current = null; }}>
              <option value="">Selecciona destino</option>
              {ws.branches.filter((b) => b._id !== branch).map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          Motivo
          <input required minLength={3} maxLength={500} value={reason} onChange={(e) => { setReason(e.target.value); key.current = null; }} placeholder="Ej. conteo semanal, par dañado…" />
        </label>
        {quantity !== '' && Number.isFinite(after) && (
          <Alert tone={after < 0 ? 'error' : 'info'}>
            Existencia resultante en esta sucursal: <strong>{after}</strong>
            {after < 0 && ' — no puede quedar negativa.'}
          </Alert>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving || after < 0}>
            {saving ? 'Registrando…' : 'Registrar movimiento'}
          </button>
        </div>
      </form>
    </Drawer>
  );
};
