import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
type CompanyOption = { _id: string; name: string };
type CustomerOption = { _id: string; name: string; companyId: string | { _id: string } };
type Interaction = {
  _id: string;
  subject: string;
  type: string;
  notes: string;
  status: string;
  customerId?: { name: string } | null;
};
type CrmLookups = { companies: CompanyOption[]; customers: CustomerOption[] };
export const CrmPage = () => {
  const { user, api } = useAuth();
  const perms = new Set(user?.roles.flatMap((r) => r.permissions) ?? []),
    can = (p: string) => perms.has('*') || perms.has(p);
  const [companies, setCompanies] = useState<CompanyOption[]>([]),
    [customers, setCustomers] = useState<CustomerOption[]>([]),
    [items, setItems] = useState<Interaction[]>([]),
    [form, setForm] = useState({
      companyId: '',
      customerId: '',
      type: 'follow_up',
      subject: '',
      notes: '',
      status: 'open',
    }),
    [error, setError] = useState(''),
    [ok, setOk] = useState('');
  const load = useCallback(async () => {
    try {
      setError('');
      const [lookups, i] = await Promise.all([
        api<CrmLookups>('/crm/lookups'),
        api<Interaction[]>('/crm/interactions'),
      ]);
      setCompanies(lookups.companies);
      setCustomers(lookups.customers);
      setItems(i);
      setForm((x) => ({ ...x, companyId: x.companyId || lookups.companies[0]?._id || '' }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setError('');
      await api('/crm/interactions', { method: 'POST', body: JSON.stringify(form) });
      setForm((x) => ({ ...x, customerId: '', subject: '', notes: '' }));
      setOk('Seguimiento registrado.');
      await load();
    } catch (x) {
      setError(x instanceof Error ? x.message : 'Error');
    }
  };
  const complete = async (id: string) => {
    try {
      setError('');
      await api('/crm/interactions/' + id, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'done' }),
      });
      setOk('Seguimiento completado.');
      await load();
    } catch (x) {
      setError(x instanceof Error ? x.message : 'Error');
    }
  };
  return (
    <section>
      <div className="page-heading">
        <div>
          <span className="eyebrow">CRM</span>
          <h1>Relación con clientes</h1>
          <p>Notas, llamadas, reuniones y seguimientos comerciales.</p>
        </div>
      </div>
      {error && <p className="form-error">{error}</p>}
      {ok && <p className="form-success">{ok}</p>}
      <div className="admin-grid">
        {can('crm.create') && (
          <form className="info-card admin-form" onSubmit={submit}>
            <h2>Nuevo seguimiento</h2>
            <label>
              Empresa
              <select
                required
                value={form.companyId}
                onChange={(e) => setForm({ ...form, companyId: e.target.value, customerId: '' })}
              >
                {companies.map((x) => (
                  <option key={x._id} value={x._id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Cliente
              <select
                required
                value={form.customerId}
                onChange={(e) => setForm({ ...form, customerId: e.target.value })}
              >
                <option value="">Selecciona un cliente</option>
                {customers
                  .filter(
                    (x) =>
                      (typeof x.companyId === 'string' ? x.companyId : x.companyId._id) ===
                      form.companyId,
                  )
                  .map((x) => (
                    <option key={x._id} value={x._id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Tipo
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                <option value="follow_up">Seguimiento</option>
                <option value="call">Llamada</option>
                <option value="email">Correo</option>
                <option value="meeting">Reunión</option>
                <option value="note">Nota</option>
              </select>
            </label>
            <label>
              Asunto
              <input
                required
                minLength={2}
                placeholder="Ej. Confirmar cotización"
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
              />
            </label>
            <label>
              Notas
              <textarea
                placeholder="Detalles y próximo paso"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </label>
            <button className="primary-button">Registrar seguimiento</button>
          </form>
        )}
        <div className="info-card">
          <h2>Actividad CRM</h2>
          <div className="data-list">
            {items.map((x) => (
              <article key={x._id}>
                <div>
                  <strong>{x.subject}</strong>
                  <span>
                    {x.customerId?.name ?? 'Cliente'} · {x.type}
                  </span>
                  <small>{x.notes}</small>
                </div>
                <div>
                  <b>{x.status === 'done' ? 'Completado' : 'Pendiente'}</b>
                  {x.status === 'open' && can('crm.update') && (
                    <button type="button" onClick={() => void complete(x._id)}>
                      Completar
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
