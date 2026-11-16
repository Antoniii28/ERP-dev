import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
type Role = {
  _id: string;
  name: string;
  description: string;
  permissions: string[];
  companyId?: string | null;
  isActive: boolean;
};
type Form = {
  name: string;
  description: string;
  permissions: string;
  companyId: string;
  isActive: boolean;
};
const empty: Form = { name: '', description: '', permissions: '', companyId: '', isActive: true };
export const RolesPage = () => {
  const { user, api } = useAuth();
  const permissions = user?.roles.flatMap((role) => role.permissions) ?? [];
  const canCreate = permissions.includes('*') || permissions.includes('roles.create');
  const canUpdate = permissions.includes('*') || permissions.includes('roles.update');
  const platform = !user?.companyId && permissions.includes('*');
  const [roles, setRoles] = useState<Role[]>([]),
    [companies, setCompanies] = useState<{ _id: string; name: string }[]>([]);
  const [form, setForm] = useState(empty),
    [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState(''),
    [success, setSuccess] = useState(''),
    [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      setRoles(await api<Role[]>('/roles'));
      if (platform) setCompanies(await api<{ _id: string; name: string }[]>('/companies'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible cargar roles');
    } finally {
      setLoading(false);
    }
  }, [api, platform]);
  useEffect(() => {
    void load();
  }, [load]);
  const reset = () => {
    setEditing(null);
    setForm(empty);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      const data = {
        name: form.name,
        description: form.description,
        permissions: form.permissions
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean),
        isActive: form.isActive,
        ...(platform ? { companyId: form.companyId || null } : {}),
      };
      await api(editing ? '/roles/' + editing : '/roles', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(data),
      });
      reset();
      setSuccess('Rol guardado. Los permisos se comprueban en cada petición.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible guardar');
    } finally {
      setSaving(false);
    }
  };
  return (
    <section>
      <div className="page-heading">
        <div>
          <h1>Roles y permisos</h1>
          <p>Delegación controlada por empresa.</p>
        </div>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="form-success" role="status">
          {success}
        </p>
      )}
      <div className="admin-grid">
        {(editing ? canUpdate : canCreate) && (
          <form className="info-card admin-form" onSubmit={submit}>
            <h2>{editing ? 'Editar rol' : 'Nuevo rol'}</h2>
            {platform && (
              <label>
                Empresa
                <select
                  required={!editing}
                  disabled={Boolean(editing)}
                  value={form.companyId}
                  onChange={(e) => setForm({ ...form, companyId: e.target.value })}
                >
                  <option value="">{editing ? 'Plataforma' : 'Selecciona empresa'}</option>
                  {companies.map((company) => (
                    <option key={company._id} value={company._id}>
                      {company.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Nombre
              <input
                required
                minLength={2}
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <label>
              Descripción
              <input
                maxLength={240}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </label>
            <label>
              Permisos separados por coma
              <textarea
                value={form.permissions}
                onChange={(e) => setForm({ ...form, permissions: e.target.value })}
                placeholder="sales.read, sales.create, products.read"
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              Rol activo
            </label>
            <button className="primary-button" disabled={saving}>
              {saving ? 'Guardando…' : 'Guardar rol'}
            </button>
            {editing && (
              <button type="button" onClick={reset}>
                Cancelar edición
              </button>
            )}
          </form>
        )}
        <div className="info-card">
          <h2>Roles registrados</h2>
          {loading && <p role="status">Cargando roles…</p>}
          <div className="data-list">
            {roles.map((role) => (
              <article key={role._id}>
                <div>
                  <strong>{role.name}</strong>
                  <span>{role.description || 'Sin descripción'}</span>
                  <small>{role.permissions.join(', ') || 'Sin permisos'}</small>
                  <b>{role.isActive ? 'Activo' : 'Inactivo'}</b>
                </div>
                {canUpdate && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(role._id);
                      setForm({
                        name: role.name,
                        description: role.description,
                        permissions: role.permissions.join(', '),
                        companyId: role.companyId ?? '',
                        isActive: role.isActive,
                      });
                    }}
                  >
                    Editar
                  </button>
                )}
              </article>
            ))}
          </div>
          {!loading && !roles.length && <p>No hay roles registrados.</p>}
        </div>
      </div>
    </section>
  );
};
