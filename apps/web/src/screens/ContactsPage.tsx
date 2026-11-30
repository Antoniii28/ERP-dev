import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../auth/WorkspaceContext';
import { RecordLifecycle } from '../components/RecordLifecycle';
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
  StatusBadge,
  dateShort,
  errorText,
  folio,
  money,
  pairs,
  useToast,
} from '../components/ui';
import { refId, type TradeDoc } from './SalesPage';

type Party = {
  _id: string;
  companyId: string;
  name: string;
  taxId?: string;
  email?: string;
  phone?: string;
  address?: string;
  isActive: boolean;
  createdAt?: string;
};
type Kind = 'customers' | 'suppliers';
const copy = {
  customers: {
    title: 'Clientes',
    one: 'cliente',
    description: 'Directorio de clientes con su historial de compras.',
    perm: 'customers',
    docs: '/sales',
    docPerm: 'sales.read',
    party: 'customerId' as const,
    stat: 'Compras',
  },
  suppliers: {
    title: 'Proveedores',
    one: 'proveedor',
    description: 'Directorio de proveedores con sus compras recibidas.',
    perm: 'suppliers',
    docs: '/purchases',
    docPerm: 'purchases.read',
    party: 'supplierId' as const,
    stat: 'Compras recibidas',
  },
};

export const CustomerTabs = () => {
  const ws = useWorkspace();
  if (!ws.can('crm.read') || !ws.canAny(['customers.read', 'customers.create'])) return null;
  return (
    <nav className="tabs" aria-label="Secciones de clientes">
      <NavLink to="/customers" end>
        Directorio
      </NavLink>
      <NavLink to="/crm">
        Seguimiento
      </NavLink>
    </nav>
  );
};

export const ContactsPage = ({ kind }: { kind: Kind }) => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const toast = useToast();
  const c = copy[kind];
  const read = ws.can(c.perm + '.read'),
    create = ws.can(c.perm + '.create'),
    update = ws.can(c.perm + '.update');
  const [items, setItems] = useState<Party[]>([]);
  const [docs, setDocs] = useState<TradeDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive' | 'all'>('active');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Party | 'new' | null>(null);

  const load = useCallback(async () => {
    if (!read) return;
    setLoading(true);
    setError('');
    try {
      const [list, history] = await Promise.all([
        api<Party[]>('/' + kind),
        ws.can(c.docPerm) && ws.companyId ? api<TradeDoc[]>(c.docs + '?companyId=' + ws.companyId).catch(() => []) : Promise.resolve([]),
      ]);
      setItems(list.filter((p) => !ws.companyId || refId(p.companyId as never) === ws.companyId));
      setDocs(history);
    } catch (e) {
      setError(errorText(e, 'No se pudo cargar el directorio.'));
    } finally {
      setLoading(false);
    }
  }, [api, kind, read, ws, c.docs, c.docPerm]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => setPage(1), [q, status]);

  const stats = useMemo(() => {
    const map = new Map<string, { count: number; total: number; last: string }>();
    for (const d of docs) {
      if (d.status !== 'completed') continue;
      const id = refId(d[c.party]);
      if (!id) continue;
      const s = map.get(id) ?? { count: 0, total: 0, last: '' };
      s.count++;
      s.total += d.total - (d.refundedTotal ?? 0);
      if (d.createdAt > s.last) s.last = d.createdAt;
      map.set(id, s);
    }
    return map;
  }, [docs, c.party]);
  const filtered = items.filter((p) => {
    if (status !== 'all' && p.isActive !== (status === 'active')) return false;
    const term = q.trim().toLocaleLowerCase();
    return !term || [p.name, p.email, p.phone, p.taxId].join(' ').toLocaleLowerCase().includes(term);
  });
  const pageSize = 25;
  const rows = filtered.slice((page - 1) * pageSize, page * pageSize);

  if (!read && !create) return <NoAccess title={c.title} />;
  return (
    <div className="page">
      <PageHead
        title={c.title}
        description={c.description}
        actions={
          create && (
            <button className="btn btn--primary" onClick={() => setOpen('new')}>
              <Icon name="plus" /> Nuevo {c.one}
            </button>
          )
        }
      />
      {kind === 'customers' && <CustomerTabs />}
      {error && <Alert tone="error" action={<button className="btn btn--sm" onClick={() => void load()}>Reintentar</button>}>{error}</Alert>}
      <div className="card">
        <div className="card__head">
          <div className="toolbar" style={{ flex: 1 }}>
            <SearchInput value={q} onChange={setQ} label={'Buscar ' + c.one} placeholder="Nombre, teléfono, correo o RFC…" />
            <div className="seg" role="group" aria-label="Estado">
              {([
                ['active', 'Activos'],
                ['inactive', 'Inactivos'],
                ['all', 'Todos'],
              ] as const).map(([k, l]) => (
                <button key={k} aria-pressed={status === k} onClick={() => setStatus(k)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
        </div>
        {loading && !items.length ? (
          <SkeletonRows rows={6} />
        ) : rows.length ? (
          <div className="table-wrap" role="region" aria-label={'Directorio de ' + c.title.toLocaleLowerCase()} tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Contacto</th>
                  <th className="hide-phone">RFC</th>
                  {ws.can(c.docPerm) && <th className="num">{c.stat}</th>}
                  {ws.can(c.docPerm) && <th className="num hide-phone">Importe</th>}
                  {ws.can(c.docPerm) && <th className="hide-phone">Última</th>}
                  <th>Estado</th>
                  <th className="actions"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const s = stats.get(p._id);
                  return (
                    <tr key={p._id} className="is-clickable" onClick={() => setOpen(p)}>
                      <td>
                        <div className="row">
                          <span className="avatar" style={{ background: 'var(--surface-3)', color: 'var(--text-2)' }} aria-hidden="true">
                            {p.name.slice(0, 1).toUpperCase()}
                          </span>
                          <span className="table__primary">{p.name}</span>
                        </div>
                      </td>
                      <td>
                        {p.phone || <span className="muted">—</span>}
                        {p.email && <span className="table__sub">{p.email}</span>}
                      </td>
                      <td className="hide-phone mono">{p.taxId || <span className="muted">—</span>}</td>
                      {ws.can(c.docPerm) && <td className="num">{s?.count ?? 0}</td>}
                      {ws.can(c.docPerm) && <td className="num hide-phone">{money(s?.total ?? 0)}</td>}
                      {ws.can(c.docPerm) && <td className="hide-phone">{s?.last ? dateShort(s.last) : <span className="muted">—</span>}</td>}
                      <td>{p.isActive ? <Badge tone="success">Activo</Badge> : <Badge>Inactivo</Badge>}</td>
                      <td className="actions">
                        <button className="btn btn--sm btn--ghost" aria-label={'Abrir ' + p.name} onClick={(e) => { e.stopPropagation(); setOpen(p); }}>
                          {update ? 'Editar' : 'Ver'} <Icon name="chevronRight" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            icon="users"
            title={q ? 'Sin coincidencias' : 'Aún no hay ' + c.title.toLocaleLowerCase() + (status === 'inactive' ? ' inactivos' : '')}
            action={create && !q && <button className="btn" onClick={() => setOpen('new')}><Icon name="plus" /> Nuevo {c.one}</button>}
          />
        )}
        {filtered.length > pageSize && (
          <div className="card__foot">
            <Pager page={page} pageSize={pageSize} total={filtered.length} onPage={setPage} noun={c.title.toLocaleLowerCase()} />
          </div>
        )}
      </div>
      {open && (
        <ContactDrawer
          kind={kind}
          party={open === 'new' ? null : open}
          docs={open === 'new' ? [] : docs.filter((d) => refId(d[c.party]) === open._id)}
          canEdit={open === 'new' ? create : update}
          onClose={() => setOpen(null)}
          onSaved={async (message) => {
            setOpen(null);
            toast(message);
            await load();
          }}
        />
      )}
    </div>
  );
};

const ContactDrawer = ({
  kind,
  party,
  docs,
  canEdit,
  onClose,
  onSaved,
}: {
  kind: Kind;
  party: Party | null;
  docs: TradeDoc[];
  canEdit: boolean;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const c = copy[kind];
  const [form, setForm] = useState({
    name: party?.name ?? '',
    phone: party?.phone ?? '',
    email: party?.email ?? '',
    taxId: party?.taxId ?? '',
    address: party?.address ?? '',
    isActive: party?.isActive ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const body = {
        name: form.name,
        phone: form.phone || undefined,
        email: form.email,
        taxId: form.taxId || undefined,
        address: form.address || undefined,
        ...(party ? { isActive: form.isActive } : { companyId: ws.companyId }),
      };
      await api('/' + kind + (party ? '/' + party._id : ''), { method: party ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      await onSaved(party ? 'Datos actualizados.' : (kind === 'customers' ? 'Cliente' : 'Proveedor') + ' registrado.');
    } catch (err) {
      setError(errorText(err, 'No se pudo guardar.'));
    } finally {
      setSaving(false);
    }
  };
  const completed = docs.filter((d) => d.status === 'completed');
  return (
    <Drawer title={party ? party.name : 'Nuevo ' + c.one} subtitle={party && !party.isActive ? 'Registro inactivo' : undefined} onClose={onClose}>
      {party && ws.can(c.docPerm) && (
        <section className="kpis" aria-label="Resumen">
          <div className="kpi">
            <span className="kpi__label">{c.stat}</span>
            <span className="kpi__value" style={{ fontSize: 18 }}>{completed.length}</span>
          </div>
          <div className="kpi">
            <span className="kpi__label">Importe neto</span>
            <span className="kpi__value" style={{ fontSize: 18 }}>{money(completed.reduce((s, d) => s + d.total - (d.refundedTotal ?? 0), 0))}</span>
          </div>
        </section>
      )}
      <form className="stack" onSubmit={(e) => void submit(e)} aria-label={'Datos del ' + c.one}>
        <fieldset disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0 }} className="stack">
          <label className="field">
            <span>Nombre<span className="field__req" aria-hidden="true" /></span>
            <input required minLength={2} maxLength={160} value={form.name} onChange={set('name')} />
          </label>
          <div className="form-grid form-grid--2">
            <label className="field">
              Teléfono
              <input type="tel" maxLength={30} value={form.phone} onChange={set('phone')} />
            </label>
            <label className="field">
              Correo
              <input type="email" value={form.email} onChange={set('email')} />
            </label>
            <label className="field">
              RFC
              <input maxLength={30} value={form.taxId} onChange={set('taxId')} />
            </label>
            <label className="field">
              Dirección
              <input maxLength={240} value={form.address} onChange={set('address')} />
            </label>
          </div>
          {party && (
            <label className="field--check">
              <input type="checkbox" checked={form.isActive} onChange={set('isActive')} /> Registro activo
            </label>
          )}
        </fieldset>
        {error && <Alert tone="error">{error}</Alert>}
        {canEdit && (
          <div className="form-actions">
            <button type="button" className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn--primary" disabled={saving}>
              {saving ? 'Guardando…' : party ? 'Guardar cambios' : 'Crear ' + c.one}
            </button>
          </div>
        )}
      </form>
      {party && (
        <RecordLifecycle
          base={`/${kind}/${party._id}`}
          noun={c.one}
          record={party}
          canArchive={ws.can(c.perm + '.update')}
          canDelete={ws.can(c.perm + '.delete')}
          onDone={onSaved}
        />
      )}
      {party && ws.can(c.docPerm) && (
        <div className="card">
          <div className="card__head" style={{ minHeight: 40 }}>
            <h3>Historial</h3>
            <span className="muted small">{docs.length} documentos</span>
          </div>
          {docs.length ? (
            <div className="list">
              {docs.slice(0, 12).map((d) => (
                <div className="list__item" key={d._id}>
                  <span className="list__main">
                    <span className="list__title">
                      #{folio(d._id)} · {pairs(d.items.reduce((a, i) => a + i.quantity, 0))}
                    </span>
                    <span className="list__sub">{dateShort(d.createdAt)}</span>
                  </span>
                  {d.status !== 'completed' && <StatusBadge status={d.status} />}
                  <span className="list__end strong">{money(d.total)}</span>
                </div>
              ))}
            </div>
          ) : (
            <Empty compact icon="receipt" title="Sin movimientos registrados" />
          )}
        </div>
      )}
    </Drawer>
  );
};
