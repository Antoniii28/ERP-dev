import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../auth/WorkspaceContext';
import {
  Alert,
  Badge,
  Card,
  Drawer,
  Empty,
  Icon,
  NoAccess,
  PageHead,
  Pager,
  SkeletonRows,
  dateTime,
  errorText,
  money,
  useToast,
} from '../components/ui';
import { BarList } from '../components/ui/Charts';

type Entry = {
  _id: string;
  type: 'income' | 'expense';
  category: string;
  description?: string;
  amount: number;
  sourceType: string;
  createdAt: string;
  branchId: { _id: string; name: string } | string;
};
const sources: Record<string, string> = {
  sale: 'Venta',
  purchase: 'Compra de mercancía',
  manual: 'Registro manual',
  sale_refund: 'Devolución de venta',
  purchase_cancel: 'Cancelación de compra',
};
/** Fecha LOCAL AAAA-MM-DD (no UTC): después de las 18:00 en México, UTC ya es el día siguiente. */
const iso = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');

export const FinancePage = () => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const toast = useToast();
  const read = ws.can('finance.read'),
    create = ws.can('finance.create');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [from, setFrom] = useState(() => iso(new Date(Date.now() - 29 * 86400000)));
  const [to, setTo] = useState(() => iso(new Date()));
  const [type, setType] = useState<'' | 'income' | 'expense'>('');
  const [source, setSource] = useState('');
  const [page, setPage] = useState(1);
  const [drawer, setDrawer] = useState(false);

  const load = useCallback(async () => {
    if (!read) return;
    setLoading(true);
    setError('');
    try {
      const data = await api<{ entries: Entry[] }>('/finance' + (ws.companyId ? '?companyId=' + ws.companyId : ''));
      setEntries(data.entries);
    } catch (e) {
      setError(errorText(e, 'No se pudieron cargar los movimientos.'));
    } finally {
      setLoading(false);
    }
  }, [api, read, ws.companyId]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => setPage(1), [from, to, type, source, ws.branchId]);

  const inScope = useMemo(
    () =>
      entries.filter((e) => {
        const day = iso(new Date(e.createdAt)); // día local, igual que los filtros
        const branch = typeof e.branchId === 'string' ? e.branchId : e.branchId?._id;
        return (!ws.branchId || branch === ws.branchId) && (!from || day >= from) && (!to || day <= to);
      }),
    [entries, from, to, ws.branchId],
  );
  const filtered = inScope.filter((e) => (!type || e.type === type) && (!source || e.sourceType === source));
  const income = inScope.filter((e) => e.type === 'income').reduce((s, e) => s + e.amount, 0);
  const expense = inScope.filter((e) => e.type === 'expense').reduce((s, e) => s + e.amount, 0);
  const byCategory = (t: 'income' | 'expense') => {
    const m = new Map<string, number>();
    for (const e of inScope.filter((x) => x.type === t)) m.set(e.category, (m.get(e.category) ?? 0) + e.amount);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => ({ key: k, label: k, value: v }));
  };
  const pageSize = 25;
  const rows = filtered.slice((page - 1) * pageSize, page * pageSize);

  if (!read && !create) return <NoAccess title="Finanzas" />;
  return (
    <div className="page">
      <PageHead
        title="Finanzas"
        description="Ingresos y egresos registrados por ventas, compras y movimientos manuales. Es flujo de caja, no utilidad contable."
        actions={
          <>
            <input type="date" aria-label="Desde" value={from} max={to} onChange={(e) => setFrom(e.target.value)} style={{ width: 150 }} />
            <input type="date" aria-label="Hasta" value={to} min={from} onChange={(e) => setTo(e.target.value)} style={{ width: 150 }} />
            {create && (
              <button className="btn btn--primary" onClick={() => setDrawer(true)}>
                <Icon name="plus" /> Registrar movimiento
              </button>
            )}
          </>
        }
      />
      {error && <Alert tone="error" action={<button className="btn btn--sm" onClick={() => void load()}>Reintentar</button>}>{error}</Alert>}
      {read && (
        <>
          <section className="kpis" aria-label="Resumen del periodo">
            <div className="kpi">
              <span className="kpi__label"><Icon name="arrowDown" /> Ingresos</span>
              <span className="kpi__value" style={{ color: 'var(--success)' }}>{money(income)}</span>
            </div>
            <div className="kpi">
              <span className="kpi__label"><Icon name="arrowUp" /> Egresos</span>
              <span className="kpi__value">{money(expense)}</span>
              <span className="kpi__meta">incluye compras de mercancía</span>
            </div>
            <div className="kpi">
              <span className="kpi__label">Flujo neto</span>
              <span className="kpi__value" style={{ color: income - expense < 0 ? 'var(--danger)' : undefined }}>{money(income - expense)}</span>
              <span className="kpi__meta">{ws.branchName || 'Todas las sucursales'}</span>
            </div>
          </section>
          <div className="grid-2">
            <Card title="Ingresos por concepto">
              {byCategory('income').length ? <BarList rows={byCategory('income')} format={money} color="var(--chart-1)" /> : <Empty compact icon="wallet" title="Sin ingresos en el periodo" />}
            </Card>
            <Card title="Egresos por concepto">
              {byCategory('expense').length ? <BarList rows={byCategory('expense')} format={money} color="var(--chart-2)" /> : <Empty compact icon="wallet" title="Sin egresos en el periodo" />}
            </Card>
          </div>
          <div className="card">
            <div className="card__head">
              <h2>Movimientos</h2>
              <div className="toolbar">
                <div className="seg" role="group" aria-label="Tipo">
                  {([
                    ['', 'Todos'],
                    ['income', 'Ingresos'],
                    ['expense', 'Egresos'],
                  ] as const).map(([k, l]) => (
                    <button key={k} aria-pressed={type === k} onClick={() => setType(k)}>
                      {l}
                    </button>
                  ))}
                </div>
                <select aria-label="Origen" value={source} onChange={(e) => setSource(e.target.value)} style={{ width: 190 }}>
                  <option value="">Cualquier origen</option>
                  {Object.entries(sources).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {loading && !entries.length ? (
              <SkeletonRows rows={8} />
            ) : rows.length ? (
              <div className="table-wrap" role="region" aria-label="Movimientos financieros" tabIndex={0}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Concepto</th>
                      <th>Origen</th>
                      <th>Sucursal</th>
                      <th className="num">Importe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((e) => (
                      <tr key={e._id}>
                        <td className="nowrap">{dateTime(e.createdAt)}</td>
                        <td>
                          <span className="table__primary">{e.category}</span>
                          {e.description && <span className="table__sub">{e.description}</span>}
                        </td>
                        <td>
                          <Badge tone={e.sourceType === 'manual' ? 'info' : 'neutral'} plain>
                            {sources[e.sourceType] ?? e.sourceType}
                          </Badge>
                        </td>
                        <td>{typeof e.branchId === 'object' ? e.branchId?.name : ''}</td>
                        <td className="num strong" style={{ color: e.type === 'income' ? 'var(--success)' : 'var(--text)' }}>
                          {e.type === 'income' ? '+' : '−'}
                          {money(e.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty icon="wallet" title="Sin movimientos con estos filtros" />
            )}
            {filtered.length > pageSize && (
              <div className="card__foot">
                <Pager page={page} pageSize={pageSize} total={filtered.length} onPage={setPage} noun="movimientos" />
              </div>
            )}
          </div>
        </>
      )}
      {drawer && (
        <EntryDrawer
          onClose={() => setDrawer(false)}
          onSaved={async () => {
            setDrawer(false);
            toast('Movimiento registrado.');
            await load();
          }}
        />
      )}
    </div>
  );
};

const EntryDrawer = ({ onClose, onSaved }: { onClose: () => void; onSaved: () => Promise<void> }) => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const [form, setForm] = useState({ branchId: ws.branchId, type: 'expense', category: '', description: '', amount: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const key = useRef<{ payload: string; key: string } | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const payload = { companyId: ws.companyId, branchId: form.branchId, type: form.type, category: form.category, description: form.description, amount: Number(form.amount) };
    const serialized = JSON.stringify(payload);
    if (key.current?.payload !== serialized) key.current = { payload: serialized, key: crypto.randomUUID() };
    setSaving(true);
    setError('');
    try {
      await api('/finance', { method: 'POST', body: JSON.stringify({ ...payload, idempotencyKey: key.current.key }) });
      await onSaved();
    } catch (err) {
      setError(errorText(err, 'No se pudo registrar el movimiento.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Drawer title="Movimiento manual" subtitle="Gastos u otros ingresos que no provienen de ventas ni compras." onClose={onClose}>
      <form className="stack" onSubmit={(e) => void submit(e)} aria-label="Movimiento manual">
        <div className="seg" role="group" aria-label="Tipo de movimiento" style={{ width: '100%' }}>
          <button type="button" style={{ flex: 1 }} aria-pressed={form.type === 'expense'} onClick={() => setForm((f) => ({ ...f, type: 'expense' }))}>
            Egreso (gasto)
          </button>
          <button type="button" style={{ flex: 1 }} aria-pressed={form.type === 'income'} onClick={() => setForm((f) => ({ ...f, type: 'income' }))}>
            Ingreso
          </button>
        </div>
        <div className="form-grid form-grid--2">
          <label className="field">
            <span>Sucursal<span className="field__req" aria-hidden="true" /></span>
            <select required value={form.branchId} onChange={set('branchId')}>
              <option value="">Selecciona sucursal</option>
              {ws.branches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Importe MXN<span className="field__req" aria-hidden="true" /></span>
            <input required type="number" min="0.01" step="0.01" inputMode="decimal" value={form.amount} onChange={set('amount')} />
          </label>
        </div>
        <label className="field">
          <span>Concepto<span className="field__req" aria-hidden="true" /></span>
          <input required minLength={2} maxLength={100} list="finance-categories" value={form.category} onChange={set('category')} placeholder="Ej. Renta, Luz, Nómina…" />
          <datalist id="finance-categories">
            {['Renta', 'Luz', 'Agua', 'Internet', 'Nómina', 'Publicidad', 'Mantenimiento', 'Papelería'].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="field">
          Descripción
          <input maxLength={300} value={form.description} onChange={set('description')} />
        </label>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Guardando…' : 'Registrar movimiento'}
          </button>
        </div>
      </form>
    </Drawer>
  );
};
