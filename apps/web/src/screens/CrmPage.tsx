import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../auth/WorkspaceContext';
import { Alert, Badge, Drawer, Empty, Icon, NoAccess, PageHead, SkeletonRows, StatusBadge, dateShort, dateTime, errorText, useToast } from '../components/ui';
import { CustomerTabs } from './ContactsPage';

type Interaction = {
  _id: string;
  type: string;
  subject: string;
  notes?: string;
  status: 'open' | 'done';
  nextActionAt?: string | null;
  createdAt: string;
  customerId: { _id: string; name: string; phone?: string; email?: string } | null;
};
const types: Record<string, string> = { note: 'Nota', call: 'Llamada', email: 'Correo', meeting: 'Visita', follow_up: 'Seguimiento' };

export const CrmPage = () => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const toast = useToast();
  const [items, setItems] = useState<Interaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'open' | 'done' | 'all'>('open');
  const [drawer, setDrawer] = useState(false);
  const [saving, setSaving] = useState('');
  const load = useCallback(async () => {
    if (!ws.can('crm.read')) return;
    setLoading(true);
    setError('');
    try {
      setItems(await api<Interaction[]>('/crm/interactions' + (ws.companyId ? '?companyId=' + ws.companyId : '')));
    } catch (e) {
      setError(errorText(e, 'No se pudo cargar el seguimiento.'));
    } finally {
      setLoading(false);
    }
  }, [api, ws]);
  useEffect(() => {
    void load();
  }, [load]);
  const toggle = async (i: Interaction) => {
    setSaving(i._id);
    try {
      await api('/crm/interactions/' + i._id + (ws.companyId ? '?companyId=' + ws.companyId : ''), {
        method: 'PATCH',
        body: JSON.stringify({ status: i.status === 'open' ? 'done' : 'open' }),
      });
      toast(i.status === 'open' ? 'Seguimiento marcado como atendido.' : 'Seguimiento reabierto.');
      await load();
    } catch (e) {
      toast(errorText(e, 'No se pudo actualizar.'), 'error');
    } finally {
      setSaving('');
    }
  };
  if (!ws.can('crm.read')) return <NoAccess title="Seguimiento de clientes" />;
  const shown = items.filter((i) => filter === 'all' || i.status === filter);
  const overdue = (i: Interaction) => i.status === 'open' && i.nextActionAt && new Date(i.nextActionAt) < new Date();
  return (
    <div className="page">
      <PageHead
        title="Clientes"
        description="Llamadas, apartados y pendientes con clientes, con fecha de próxima acción."
        actions={
          ws.can('crm.create') && (
            <button className="btn btn--primary" onClick={() => setDrawer(true)}>
              <Icon name="plus" /> Nuevo seguimiento
            </button>
          )
        }
      />
      <CustomerTabs />
      {error && <Alert tone="error" action={<button className="btn btn--sm" onClick={() => void load()}>Reintentar</button>}>{error}</Alert>}
      <div className="card">
        <div className="card__head">
          <div className="seg" role="group" aria-label="Estado del seguimiento">
            {([
              ['open', 'Pendientes'],
              ['done', 'Atendidos'],
              ['all', 'Todos'],
            ] as const).map(([k, l]) => (
              <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                {l} <span className="tab-count">{k === 'all' ? items.length : items.filter((i) => i.status === k).length}</span>
              </button>
            ))}
          </div>
        </div>
        {loading && !items.length ? (
          <SkeletonRows rows={5} />
        ) : shown.length ? (
          <div className="table-wrap" role="region" aria-label="Seguimientos" tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Asunto</th>
                  <th>Tipo</th>
                  <th>Próxima acción</th>
                  <th>Estado</th>
                  {ws.can('crm.update') && <th className="actions"><span className="sr-only">Acciones</span></th>}
                </tr>
              </thead>
              <tbody>
                {shown.map((i) => (
                  <tr key={i._id}>
                    <td>
                      <span className="table__primary">{i.customerId?.name ?? 'Cliente no disponible'}</span>
                      {i.customerId?.phone && <span className="table__sub">{i.customerId.phone}</span>}
                    </td>
                    <td>
                      <span className="table__primary">{i.subject}</span>
                      {i.notes && <span className="table__sub">{i.notes}</span>}
                    </td>
                    <td>{types[i.type] ?? i.type}</td>
                    <td className="nowrap">
                      {i.nextActionAt ? dateShort(i.nextActionAt) : <span className="muted">—</span>}
                      {overdue(i) && <span className="table__sub" style={{ color: 'var(--danger)' }}>Vencido</span>}
                    </td>
                    <td>
                      <StatusBadge status={i.status} />
                    </td>
                    {ws.can('crm.update') && (
                      <td className="actions">
                        <button className="btn btn--sm" disabled={saving === i._id} onClick={() => void toggle(i)}>
                          {i.status === 'open' ? (
                            <>
                              <Icon name="check" /> Atendido
                            </>
                          ) : (
                            'Reabrir'
                          )}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon="users" title={filter === 'open' ? 'Sin seguimientos pendientes' : 'Sin seguimientos registrados'}>
            {ws.can('crm.create')
              ? 'Registra llamadas, apartados o avisos de llegada de mercancía para no perder ventas.'
              : 'Tu rol puede consultar seguimientos; solicitar el permiso de registro al administrador.'}
          </Empty>
        )}
      </div>
      {drawer && (
        <NewInteraction
          onClose={() => setDrawer(false)}
          onSaved={async () => {
            setDrawer(false);
            toast('Seguimiento registrado.');
            await load();
          }}
        />
      )}
      <p className="muted small">Última actualización: {dateTime(new Date())}</p>
    </div>
  );
};

const NewInteraction = ({ onClose, onSaved }: { onClose: () => void; onSaved: () => Promise<void> }) => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const [form, setForm] = useState({ customerId: '', type: 'follow_up', subject: '', notes: '', nextActionAt: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api('/crm/interactions', {
        method: 'POST',
        body: JSON.stringify({
          companyId: ws.companyId,
          customerId: form.customerId,
          type: form.type,
          subject: form.subject,
          notes: form.notes || undefined,
          status: 'open',
          nextActionAt: form.nextActionAt ? new Date(form.nextActionAt + 'T12:00:00').toISOString() : null,
        }),
      });
      await onSaved();
    } catch (err) {
      setError(errorText(err, 'No se pudo registrar el seguimiento.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Drawer title="Nuevo seguimiento" subtitle="Ej. avisar cuando llegue la talla 26, confirmar apartado." onClose={onClose}>
      <form className="stack" onSubmit={(e) => void submit(e)} aria-label="Nuevo seguimiento">
        <label className="field">
          <span>Cliente<span className="field__req" aria-hidden="true" /></span>
          <select required value={form.customerId} onChange={set('customerId')}>
            <option value="">Selecciona cliente</option>
            {ws.customers.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="form-grid form-grid--2">
          <label className="field">
            Tipo
            <select value={form.type} onChange={set('type')}>
              {Object.entries(types).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Próxima acción
            <input type="date" value={form.nextActionAt} onChange={set('nextActionAt')} />
          </label>
        </div>
        <label className="field">
          <span>Asunto<span className="field__req" aria-hidden="true" /></span>
          <input required minLength={2} value={form.subject} onChange={set('subject')} placeholder="Ej. Avisar llegada de Bota Sierra talla 27" />
        </label>
        <label className="field">
          Notas
          <textarea maxLength={1000} value={form.notes} onChange={set('notes')} />
        </label>
        {!ws.customers.length && <Badge tone="warning">Registra primero al cliente en el directorio.</Badge>}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Guardando…' : 'Registrar seguimiento'}
          </button>
        </div>
      </form>
    </Drawer>
  );
};
