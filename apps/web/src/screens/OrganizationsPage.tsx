import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../auth/WorkspaceContext';
import { Alert, Badge, Drawer, Empty, Icon, PageHead, errorText, useToast } from '../components/ui';
import { RecordLifecycle } from '../components/RecordLifecycle';

type Company = {
  _id: string;
  name: string;
  legalName?: string;
  taxId?: string;
  email?: string;
  phone?: string;
  timezone?: string;
  isActive: boolean;
};
type Branch = {
  _id: string;
  companyId: Company | string;
  name: string;
  code: string;
  address?: string;
  phone?: string;
  isActive: boolean;
};
type CompanyForm = { name: string; legalName: string; taxId: string; email: string; phone: string; timezone: string; isActive: boolean };
type BranchForm = { companyId: string; name: string; code: string; address: string; phone: string; isActive: boolean };
/** Zonas IANA habituales en México; los periodos de reportes se calculan con la zona de la empresa. */
const TIMEZONES: Array<[string, string]> = [
  ['America/Mexico_City', 'Centro (Ciudad de México, Tlaxcala, Puebla)'],
  ['America/Monterrey', 'Noreste (Monterrey)'],
  ['America/Merida', 'Sureste (Mérida)'],
  ['America/Cancun', 'Quintana Roo (Cancún)'],
  ['America/Chihuahua', 'Chihuahua'],
  ['America/Mazatlan', 'Pacífico (Mazatlán)'],
  ['America/Hermosillo', 'Sonora (Hermosillo)'],
  ['America/Tijuana', 'Noroeste (Tijuana)'],
];
const tzLabel = (tz?: string) => TIMEZONES.find(([id]) => id === (tz || 'America/Mexico_City'))?.[1] ?? tz;
const companyOf = (b: Branch) => (typeof b.companyId === 'string' ? b.companyId : b.companyId._id);

const Field = ({ label, required, children, hint }: { label: string; required?: boolean; children: ReactNode; hint?: string }) => (
  <label className="field">
    <span>
      {label}
      {required && <span className="field__req" aria-hidden="true" />}
    </span>
    {children}
    {hint && <span className="field__hint">{hint}</span>}
  </label>
);

export const OrganizationsPage = () => {
  const { user, api } = useAuth();
  const ws = useWorkspace();
  const toast = useToast();
  const platform = !user?.companyId;
  const [companies, setCompanies] = useState<Company[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [error, setError] = useState('');
  const [companyDrawer, setCompanyDrawer] = useState<Company | 'new' | null>(null);
  const [branchDrawer, setBranchDrawer] = useState<Branch | 'new' | null>(null);
  const load = useCallback(async () => {
    try {
      setError('');
      setCompanies(ws.can('companies.read') ? await api<Company[]>('/companies') : []);
      setBranches(ws.can('branches.read') ? await api<Branch[]>('/branches') : []);
    } catch (e) {
      setError(errorText(e, 'No fue posible cargar la organización.'));
    }
  }, [api, ws]);
  useEffect(() => {
    void load();
  }, [load]);
  const saved = async (message: string) => {
    setCompanyDrawer(null);
    setBranchDrawer(null);
    toast(message);
    await load();
  };
  const companyName = (id: string) => companies.find((c) => c._id === id)?.name ?? '';
  return (
    <section className="page">
      <PageHead
        title={platform ? 'Empresas y sucursales' : 'Empresa y sucursales'}
        description="Datos fiscales y de contacto, zona horaria para los reportes y puntos de venta."
        actions={
          <div className="btn-group">
            {ws.can('companies.create') && (
              <button className="btn" onClick={() => setCompanyDrawer('new')}>
                <Icon name="plus" /> Nueva empresa
              </button>
            )}
            {ws.can('branches.create') && (
              <button className="btn btn--primary" onClick={() => setBranchDrawer('new')}>
                <Icon name="plus" /> Nueva sucursal
              </button>
            )}
          </div>
        }
      />
      {error && <Alert tone="error">{error}</Alert>}
      {ws.can('companies.read') && (
        <div className="card">
          <div className="card__head">
            <h2>{platform ? 'Empresas' : 'Empresa'}</h2>
          </div>
          {companies.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Nombre comercial</th>
                    <th className="hide-phone">Razón social · RFC</th>
                    <th className="hide-phone">Contacto</th>
                    <th className="hide-phone">Zona horaria</th>
                    <th>Estado</th>
                    {ws.can('companies.update') && <th className="actions"><span className="sr-only">Acciones</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {companies.map((c) => (
                    <tr key={c._id}>
                      <td>
                        <span className="table__primary">{c.name}</span>
                        <span className="table__sub">
                          {branches.filter((b) => companyOf(b) === c._id).length} sucursal(es)
                        </span>
                      </td>
                      <td className="hide-phone">
                        <span>{c.legalName || <span className="muted">Sin razón social</span>}</span>
                        <span className="table__sub mono">{c.taxId || 'Sin RFC'}</span>
                      </td>
                      <td className="hide-phone">
                        <span>{c.email || <span className="muted">Sin correo</span>}</span>
                        <span className="table__sub">{c.phone || ''}</span>
                      </td>
                      <td className="hide-phone small">{tzLabel(c.timezone)}</td>
                      <td>{c.isActive ? <Badge tone="success">Activa</Badge> : <Badge>Inactiva</Badge>}</td>
                      {ws.can('companies.update') && (
                        <td className="actions">
                          <button className="btn btn--ghost btn--sm" onClick={() => setCompanyDrawer(c)} aria-label={'Editar empresa ' + c.name}>
                            <Icon name="edit" /> <span className="hide-phone">Editar</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty icon="store" title="No hay empresas registradas" />
          )}
        </div>
      )}
      {ws.can('branches.read') && (
        <div className="card">
          <div className="card__head">
            <h2>Sucursales</h2>
          </div>
          {branches.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Sucursal</th>
                    <th className="hide-phone">Dirección</th>
                    <th className="hide-phone">Teléfono</th>
                    <th>Estado</th>
                    {ws.can('branches.update') && <th className="actions"><span className="sr-only">Acciones</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {branches.map((b) => (
                    <tr key={b._id}>
                      <td>
                        <span className="table__primary">{b.name}</span>
                        <span className="table__sub">
                          <span className="mono">{b.code}</span>
                          {platform && ' · ' + (typeof b.companyId === 'string' ? companyName(b.companyId) : b.companyId.name)}
                        </span>
                      </td>
                      <td className="hide-phone">{b.address || <span className="muted">Sin dirección</span>}</td>
                      <td className="hide-phone">{b.phone || '—'}</td>
                      <td>{b.isActive ? <Badge tone="success">Activa</Badge> : <Badge>Inactiva</Badge>}</td>
                      {ws.can('branches.update') && (
                        <td className="actions">
                          <button className="btn btn--ghost btn--sm" onClick={() => setBranchDrawer(b)} aria-label={'Editar sucursal ' + b.name}>
                            <Icon name="edit" /> <span className="hide-phone">Editar</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty icon="pin" title="No hay sucursales registradas" />
          )}
        </div>
      )}
      {companyDrawer && <CompanyDrawer company={companyDrawer === 'new' ? null : companyDrawer} onClose={() => setCompanyDrawer(null)} onSaved={saved} />}
      {branchDrawer && (
        <BranchDrawer branch={branchDrawer === 'new' ? null : branchDrawer} companies={companies.filter((c) => c.isActive)} onClose={() => setBranchDrawer(null)} onSaved={saved} />
      )}
    </section>
  );
};

const CompanyDrawer = ({ company, onClose, onSaved }: { company: Company | null; onClose: () => void; onSaved: (m: string) => Promise<void> }) => {
  const ws = useWorkspace();
  const { api } = useAuth();
  const [form, setForm] = useState<CompanyForm>({
    name: company?.name ?? '',
    legalName: company?.legalName ?? '',
    taxId: company?.taxId ?? '',
    email: company?.email ?? '',
    phone: company?.phone ?? '',
    timezone: company?.timezone || 'America/Mexico_City',
    isActive: company?.isActive ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof CompanyForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const { isActive, ...data } = form;
      await api(company ? '/companies/' + company._id : '/companies', { method: company ? 'PATCH' : 'POST', body: JSON.stringify(company ? { ...data, isActive } : data) });
      await onSaved(company ? 'Empresa actualizada' : 'Empresa creada');
    } catch (x) {
      setError(errorText(x, 'No fue posible guardar la empresa.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Drawer title={company ? 'Editar empresa' : 'Nueva empresa'} subtitle={company?.name} onClose={onClose}>
      <form className="stack" aria-label="Empresa" onSubmit={(e) => void submit(e)}>
        <div className="form-section">
          <span className="form-section__title">Identificación</span>
          <Field label="Nombre comercial" required>
            <input required minLength={2} maxLength={120} value={form.name} onChange={set('name')} placeholder="Ej. Zapatería Paso Bonito" />
          </Field>
          <div className="form-grid form-grid--2">
            <Field label="Razón social">
              <input maxLength={160} value={form.legalName} onChange={set('legalName')} />
            </Field>
            <Field label="RFC">
              <input maxLength={30} value={form.taxId} onChange={set('taxId')} className="mono" />
            </Field>
          </div>
        </div>
        <div className="form-section">
          <span className="form-section__title">Contacto</span>
          <div className="form-grid form-grid--2">
            <Field label="Correo">
              <input type="email" value={form.email} onChange={set('email')} />
            </Field>
            <Field label="Teléfono">
              <input maxLength={30} value={form.phone} onChange={set('phone')} />
            </Field>
          </div>
        </div>
        <div className="form-section">
          <span className="form-section__title">Operación</span>
          <Field label="Zona horaria del negocio" hint="Define a qué día pertenece cada venta en el inicio, reportes y PDF.">
            <select value={form.timezone} onChange={set('timezone')}>
              {TIMEZONES.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          {company && (
            <label className="field--check">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Empresa activa (si se desactiva, no se pueden registrar operaciones)
            </label>
          )}
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Guardando…' : company ? 'Guardar cambios' : 'Crear empresa'}
          </button>
        </div>
      </form>
      {company && (
        <RecordLifecycle
          base={`/companies/${company._id}`}
          noun="empresa"
          record={company}
          canArchive={false}
          canDelete={ws.can('companies.create')}
          onDone={onSaved}
          hint="Para dejar de usarla, desmarca «Empresa activa» y guarda. Solo se puede eliminar una empresa vacía: sin usuarios, sucursales, catálogo, contactos ni documentos."
          blockedAdvice="Desactívala para conservar su información; puedes reactivarla cuando quieras."
        />
      )}
    </Drawer>
  );
};

const BranchDrawer = ({ branch, companies, onClose, onSaved }: { branch: Branch | null; companies: Company[]; onClose: () => void; onSaved: (m: string) => Promise<void> }) => {
  const ws = useWorkspace();
  const { api, user } = useAuth();
  const [form, setForm] = useState<BranchForm>({
    companyId: branch ? companyOf(branch) : (companies[0]?._id ?? user?.companyId ?? ''),
    name: branch?.name ?? '',
    code: branch?.code ?? '',
    address: branch?.address ?? '',
    phone: branch?.phone ?? '',
    isActive: branch?.isActive ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof BranchForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const { companyId, isActive, ...data } = form;
      await api(branch ? '/branches/' + branch._id : '/branches', {
        method: branch ? 'PATCH' : 'POST',
        body: JSON.stringify(branch ? { ...data, isActive } : { ...data, ...(companyId ? { companyId } : {}) }),
      });
      await onSaved(branch ? 'Sucursal actualizada' : 'Sucursal creada');
    } catch (x) {
      setError(errorText(x, 'No fue posible guardar la sucursal.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Drawer title={branch ? 'Editar sucursal' : 'Nueva sucursal'} subtitle={branch?.name} onClose={onClose}>
      <form className="stack" aria-label="Sucursal" onSubmit={(e) => void submit(e)}>
        <div className="form-section">
          <span className="form-section__title">Sucursal</span>
          {!branch && companies.length > 1 && (
            <Field label="Empresa de la sucursal" required>
              <select required value={form.companyId} onChange={set('companyId')}>
                <option value="">Selecciona empresa</option>
                {companies.map((x) => (
                  <option key={x._id} value={x._id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="form-grid form-grid--2">
            <Field label="Nombre" required>
              <input required maxLength={120} value={form.name} onChange={set('name')} placeholder="Ej. Centro" />
            </Field>
            <Field label="Código" required hint="Corto y único; aparece en tickets.">
              <input required maxLength={30} value={form.code} onChange={set('code')} className="mono" placeholder="Ej. CENTRO" />
            </Field>
          </div>
          <Field label="Dirección">
            <input maxLength={240} value={form.address} onChange={set('address')} />
          </Field>
          <Field label="Teléfono">
            <input maxLength={30} value={form.phone} onChange={set('phone')} />
          </Field>
          {branch && (
            <label className="field--check">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Sucursal activa
            </label>
          )}
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Guardando…' : branch ? 'Guardar cambios' : 'Crear sucursal'}
          </button>
        </div>
      </form>
      {branch && (
        <RecordLifecycle
          base={`/branches/${branch._id}`}
          noun="sucursal"
          record={branch}
          canArchive={false}
          canDelete={ws.can('branches.delete')}
          onDone={onSaved}
          hint="Para dejar de usarla, desmarca «Sucursal activa» y guarda. Solo se puede eliminar una sucursal sin ventas, compras, movimientos, finanzas ni existencias."
          blockedAdvice="Desactívala para conservar su historial; puedes reactivarla cuando quieras."
        />
      )}
    </Drawer>
  );
};
