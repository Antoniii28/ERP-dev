import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';

type Role = { _id: string; name: string; companyId?: string | null };
type User = {
  _id: string;
  username: string;
  email: string;
  firstName?: string;
  lastName?: string;
  companyId?: string | null;
  isActive: boolean;
  roleIds: Role[];
};
type Form = {
  username: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  companyId: string;
  roleIds: string[];
  isActive: boolean;
};
type Lookups = { companies: { _id: string; name: string }[]; roles: Role[] };
const empty: Form = {
  username: '',
  email: '',
  password: '',
  firstName: '',
  lastName: '',
  companyId: '',
  roleIds: [],
  isActive: true,
};
export const UsersPage = () => {
  const { user, api } = useAuth();
  const permissions = user?.roles.flatMap((role) => role.permissions) ?? [];
  const canCreate = permissions.includes('*') || permissions.includes('users.create');
  const canUpdate = permissions.includes('*') || permissions.includes('users.update');
  const [users, setUsers] = useState<User[]>([]),
    [lookups, setLookups] = useState<Lookups>({ companies: [], roles: [] });
  const [form, setForm] = useState<Form>(empty),
    [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState(''),
    [success, setSuccess] = useState(''),
    [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const load = useCallback(async () => {
    try {
      setError('');
      setLoading(true);
      const [data, options] = await Promise.all([
        api<User[]>('/users'),
        canCreate || canUpdate
          ? api<Lookups>('/users/lookups')
          : Promise.resolve({ companies: [], roles: [] }),
      ]);
      setUsers(data);
      setLookups(options);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar usuarios');
    } finally {
      setLoading(false);
    }
  }, [api, canCreate, canUpdate]);
  useEffect(() => {
    void load();
  }, [load]);
  const reset = () => {
    setEditing(null);
    setForm({ ...empty, companyId: user?.companyId ?? '' });
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      const payload = {
        ...form,
        companyId: form.companyId || user?.companyId,
        ...(form.password ? { password: form.password } : {}),
      };
      if (!form.password) delete (payload as Partial<Form>).password;
      if (editing && !users.find((item) => item._id === editing)?.companyId && companyId)
        await api('/users/' + editing + '/company', {
          method: 'PATCH',
          body: JSON.stringify({ companyId, roleIds: form.roleIds }),
        });
      await api(editing ? '/users/' + editing : '/users', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      reset();
      setSuccess(
        editing
          ? 'Usuario actualizado. Sus sesiones anteriores fueron revocadas.'
          : 'Usuario creado en su empresa.',
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible guardar');
    } finally {
      setSaving(false);
    }
  };
  const companyId = form.companyId || user?.companyId || '';
  const filteredRoles = lookups.roles.filter((role) => (role.companyId ?? '') === companyId);
  return (
    <section>
      <div className="page-heading">
        <div>
          <h1>Usuarios</h1>
          <p>Cuentas, empresa y roles de acceso.</p>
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
            <h2>{editing ? 'Editar usuario' : 'Nuevo usuario'}</h2>
            <label>
              Empresa
              <select
                required={!editing || Boolean(companyId)}
                disabled={
                  Boolean(
                    editing &&
                    (users.find((item) => item._id === editing)?.companyId || editing === user?.id),
                  ) || Boolean(user?.companyId)
                }
                value={companyId}
                onChange={(e) => setForm({ ...form, companyId: e.target.value, roleIds: [] })}
              >
                <option value="">
                  {editing && !companyId ? 'Administración de plataforma' : 'Selecciona empresa'}
                </option>
                {lookups.companies.map((company) => (
                  <option key={company._id} value={company._id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Usuario
              <input
                required
                minLength={2}
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
              />
            </label>
            <label>
              Nombre
              <input
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              />
            </label>
            <label>
              Apellidos
              <input
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              />
            </label>
            <label>
              Correo
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </label>
            <label>
              {editing ? 'Nueva contraseña (opcional)' : 'Contraseña'}
              <input
                type="password"
                required={!editing}
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </label>
            <fieldset>
              <legend>Roles de la empresa</legend>
              {filteredRoles.map((role) => (
                <label key={role._id}>
                  <input
                    type="checkbox"
                    checked={form.roleIds.includes(role._id)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        roleIds: e.target.checked
                          ? [...form.roleIds, role._id]
                          : form.roleIds.filter((id) => id !== role._id),
                      })
                    }
                  />
                  {role.name}
                </label>
              ))}
              {!filteredRoles.length && <p>No hay roles disponibles para esta empresa.</p>}
            </fieldset>
            {editing && (
              <label>
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                Cuenta activa
              </label>
            )}
            <button className="primary-button" disabled={saving}>
              {saving ? 'Guardando…' : 'Guardar usuario'}
            </button>
            {editing && (
              <button type="button" onClick={reset}>
                Cancelar edición
              </button>
            )}
          </form>
        )}
        <div className="info-card">
          <h2>Usuarios registrados</h2>
          <label>
            Buscar usuario
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          {loading && <p role="status">Cargando usuarios…</p>}
          <div className="data-list">
            {users
              .filter((item) =>
                (item.username + ' ' + item.email).toLowerCase().includes(search.toLowerCase()),
              )
              .map((item) => (
                <article key={item._id}>
                  <div>
                    <strong>{item.firstName || item.username}</strong>
                    <span>{item.email}</span>
                    <small>
                      {item.roleIds.map((role) => role.name).join(', ') || 'Sin rol'} ·{' '}
                      {item.isActive ? 'Activo' : 'Inactivo'}
                    </small>
                  </div>
                  {canUpdate && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(item._id);
                        setForm({
                          ...empty,
                          username: item.username,
                          email: item.email,
                          firstName: item.firstName ?? '',
                          lastName: item.lastName ?? '',
                          companyId: item.companyId ?? '',
                          isActive: item.isActive,
                          roleIds: item.roleIds.map((role) => role._id),
                        });
                      }}
                    >
                      Editar
                    </button>
                  )}
                </article>
              ))}
          </div>
          {!loading && !users.length && <p>No hay usuarios registrados.</p>}
        </div>
      </div>
    </section>
  );
};
