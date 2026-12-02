import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../auth/WorkspaceContext';
import { Alert, Badge, Dialog, Drawer, Empty, Icon, PageHead, SearchInput, SkeletonRows, errorText, useToast } from '../components/ui';
import { PasswordFields, passwordConfirmError } from '../components/PasswordFields';
import { RecordLifecycle } from '../components/RecordLifecycle';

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
type Form = { username: string; email: string; password: string; firstName: string; lastName: string; companyId: string; roleIds: string[] };
type Lookups = { companies: { _id: string; name: string }[]; roles: Role[] };
const empty: Form = { username: '', email: '', password: '', firstName: '', lastName: '', companyId: '', roleIds: [] };
const fullName = (u: User) => [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username;

export const UsersPage = () => {
  const { user, api } = useAuth();
  const ws = useWorkspace();
  const toast = useToast();
  const canCreate = ws.can('users.create');
  const canUpdate = ws.can('users.update');
  const [users, setUsers] = useState<User[]>([]);
  const [lookups, setLookups] = useState<Lookups>({ companies: [], roles: [] });
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const [toggling, setToggling] = useState<User | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const load = useCallback(async () => {
    try {
      setError('');
      setLoading(true);
      const [data, options] = await Promise.all([
        api<User[]>('/users'),
        canCreate || canUpdate ? api<Lookups>('/users/lookups') : Promise.resolve({ companies: [], roles: [] }),
      ]);
      setUsers(data);
      setLookups(options);
    } catch (e) {
      setError(errorText(e, 'No fue posible cargar los usuarios.'));
    } finally {
      setLoading(false);
    }
  }, [api, canCreate, canUpdate]);
  useEffect(() => {
    void load();
  }, [load]);
  const companyName = (id?: string | null) => (id ? lookups.companies.find((c) => c._id === id)?.name : 'Plataforma');
  const rows = useMemo(
    () =>
      users.filter(
        (u) =>
          (status === 'all' || (status === 'active') === u.isActive) &&
          (fullName(u) + ' ' + u.username + ' ' + u.email).toLowerCase().includes(search.trim().toLowerCase()),
      ),
    [users, search, status],
  );
  const setActive = async (target: User, isActive: boolean) => {
    setToggling(null);
    try {
      await api('/users/' + target._id, { method: 'PATCH', body: JSON.stringify({ isActive }) });
      toast(isActive ? 'Usuario activado' : 'Usuario desactivado; sus sesiones se cerraron');
      await load();
    } catch (e) {
      setError(errorText(e, 'No fue posible cambiar el estado.'));
    }
  };
  return (
    <section className="page">
      <PageHead
        title="Usuarios"
        description="Cuentas del personal, su empresa y los roles que determinan lo que pueden hacer."
        actions={
          canCreate && (
            <button className="btn btn--primary" onClick={() => setEditing('new')}>
              <Icon name="plus" /> Nuevo usuario
            </button>
          )
        }
      />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="card">
        <div className="toolbar">
          <SearchInput value={search} onChange={setSearch} placeholder="Buscar por nombre, usuario o correo" label="Buscar usuario" />
          <div className="seg" role="group" aria-label="Estado">
            {(
              [
                ['all', 'Todos'],
                ['active', 'Activos'],
                ['inactive', 'Inactivos'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)}>
                {l}
              </button>
            ))}
          </div>
        </div>
        {loading && !users.length ? (
          <div className="card__body">
            <SkeletonRows rows={4} />
          </div>
        ) : rows.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Persona</th>
                  <th className="hide-phone">Correo</th>
                  <th>Rol</th>
                  <th>Estado</th>
                  {canUpdate && <th className="actions"><span className="sr-only">Acciones</span></th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <tr key={item._id}>
                    <td>
                      <span className="table__primary">{fullName(item)}</span>
                      <span className="table__sub">
                        @{item.username}
                        {!user?.companyId && ' · ' + (companyName(item.companyId) ?? 'Empresa')}
                      </span>
                    </td>
                    <td className="hide-phone">{item.email}</td>
                    <td>{item.roleIds.map((r) => r.name).join(', ') || <span className="muted">Sin rol</span>}</td>
                    <td>{item.isActive ? <Badge tone="success">Activo</Badge> : <Badge>Inactivo</Badge>}</td>
                    {canUpdate && (
                      <td className="actions">
                        <div className="btn-group" style={{ flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                          <button className="btn btn--ghost btn--sm" onClick={() => setEditing(item)} aria-label={'Editar ' + fullName(item)}>
                            <Icon name="edit" /> <span className="hide-phone">Editar</span>
                          </button>
                          {item._id !== user?.id &&
                            (item.isActive ? (
                              <button className="btn btn--ghost btn--sm btn--danger" onClick={() => setToggling(item)}>
                                Desactivar
                              </button>
                            ) : (
                              <button className="btn btn--ghost btn--sm" onClick={() => void setActive(item, true)}>
                                Activar
                              </button>
                            ))}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon="users" title={users.length ? 'Sin coincidencias' : 'No hay usuarios registrados'}>
            {users.length ? 'Prueba con otro nombre o estado.' : 'Crea la primera cuenta del personal.'}
          </Empty>
        )}
      </div>
      {toggling && (
        <Dialog title="¿Desactivar usuario?" onClose={() => setToggling(null)}>
          <div className="stack">
            <p>
              <strong>{fullName(toggling)}</strong> no podrá iniciar sesión y sus sesiones abiertas se cerrarán. Sus ventas y movimientos se conservan. Puedes volver a activarlo cuando quieras.
            </p>
            <div className="form-actions">
              <button className="btn" onClick={() => setToggling(null)}>
                Cancelar
              </button>
              <button className="btn btn--danger-solid" onClick={() => void setActive(toggling, false)}>
                Desactivar
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {editing && (
        <UserForm
          target={editing === 'new' ? null : editing}
          lookups={lookups}
          onLookupsChanged={load}
          onClose={() => setEditing(null)}
          onSaved={async (message) => {
            setEditing(null);
            toast(message);
            await load();
          }}
        />
      )}
    </section>
  );
};

const UserForm = ({ target, lookups, onLookupsChanged, onClose, onSaved }: { target: User | null; lookups: Lookups; onLookupsChanged: () => Promise<void>; onClose: () => void; onSaved: (m: string) => Promise<void> }) => {
  const { user, api } = useAuth();
  const ws = useWorkspace();
  // La confirmación vive solo aquí: nunca forma parte del cuerpo que se envía a la API.
  const [confirm, setConfirm] = useState('');
  const [creatingRoles, setCreatingRoles] = useState(false);
  const [form, setForm] = useState<Form>(
    target
      ? { ...empty, username: target.username, email: target.email, firstName: target.firstName ?? '', lastName: target.lastName ?? '', companyId: target.companyId ?? '', roleIds: target.roleIds.map((r) => r._id) }
      : { ...empty, companyId: user?.companyId ?? '' },
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const companyId = form.companyId || user?.companyId || '';
  // Roles de la empresa elegida. Los roles globales (plataforma, «*») solo aparecen al editar una cuenta de plataforma:
  // nunca se ofrecen para un usuario de empresa, porque la API los rechaza con razón.
  const editingPlatformAccount = Boolean(target && !target.companyId && !companyId);
  const roles = companyId || editingPlatformAccount ? lookups.roles.filter((role) => (role.companyId ?? '') === companyId) : [];
  const createBaseRoles = async () => {
    setCreatingRoles(true);
    setError('');
    try {
      await api('/roles/base', { method: 'POST', body: JSON.stringify(user?.companyId ? {} : { companyId }) });
      await onLookupsChanged();
    } catch (e) {
      setError(errorText(e, 'No fue posible crear los roles base.'));
    } finally {
      setCreatingRoles(false);
    }
  };
  const companyLocked = Boolean(user?.companyId) || Boolean(target && (target.companyId || target._id === user?.id));
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const mismatch = passwordConfirmError(form.password, confirm);
    if (mismatch) return setError(mismatch);
    if (companyId && !form.roleIds.length) return setError('Selecciona al menos un rol de la empresa.');
    setSaving(true);
    setError('');
    try {
      const { password, ...rest } = form;
      const payload = { ...rest, companyId: companyId || undefined, ...(password ? { password } : {}) };
      if (target && !target.companyId && companyId)
        await api('/users/' + target._id + '/company', { method: 'PATCH', body: JSON.stringify({ companyId, roleIds: form.roleIds }) });
      await api(target ? '/users/' + target._id : '/users', { method: target ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
      await onSaved(target ? 'Usuario actualizado. Sus sesiones anteriores se cerraron.' : 'Usuario creado');
    } catch (e) {
      setError(errorText(e, 'No fue posible guardar el usuario.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Drawer title={target ? 'Editar usuario' : 'Nuevo usuario'} subtitle={target ? '@' + target.username : 'La persona usará su correo y contraseña para entrar.'} onClose={onClose}>
      <form className="stack" aria-label="Usuario" onSubmit={(e) => void submit(e)}>
        <div className="form-section">
          <span className="form-section__title">Datos personales</span>
          <div className="form-grid form-grid--2">
            <label className="field">
              Nombre
              <input maxLength={80} value={form.firstName} onChange={set('firstName')} autoComplete="off" />
            </label>
            <label className="field">
              Apellidos
              <input maxLength={80} value={form.lastName} onChange={set('lastName')} autoComplete="off" />
            </label>
          </div>
        </div>
        <div className="form-section">
          <span className="form-section__title">Acceso</span>
          <div className="form-grid form-grid--2">
            <label className="field">
              <span>
                Usuario<span className="field__req" aria-hidden="true" />
              </span>
              <input required minLength={2} value={form.username} onChange={set('username')} autoComplete="off" />
            </label>
            <label className="field">
              <span>
                Correo<span className="field__req" aria-hidden="true" />
              </span>
              <input required type="email" value={form.email} onChange={set('email')} autoComplete="off" />
            </label>
          </div>
          <PasswordFields
            idPrefix="user"
            label={target ? 'Nueva contraseña (opcional)' : 'Contraseña'}
            hint={target ? 'Déjala vacía para conservar la actual.' : 'Mínimo 8 caracteres. Compártela en persona.'}
            required={!target}
            password={form.password}
            confirm={confirm}
            onPassword={(password) => setForm({ ...form, password })}
            onConfirm={setConfirm}
          />
        </div>
        <div className="form-section">
          <span className="form-section__title">Empresa y rol</span>
          {!user?.companyId && (
            <label className="field">
              Empresa
              <select required={!target || Boolean(companyId)} disabled={companyLocked} value={companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value, roleIds: [] })}>
                <option value="">{target && !companyId ? 'Administración de plataforma' : 'Selecciona empresa'}</option>
                {lookups.companies.map((company) => (
                  <option key={company._id} value={company._id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <fieldset className="perm-group">
            <legend>Roles</legend>
            {roles.map((role) => (
              <label key={role._id} className="field--check">
                <input
                  type="checkbox"
                  checked={form.roleIds.includes(role._id)}
                  onChange={(e) => setForm({ ...form, roleIds: e.target.checked ? [...form.roleIds, role._id] : form.roleIds.filter((id) => id !== role._id) })}
                />
                {role.name}
              </label>
            ))}
            {!companyId && !editingPlatformAccount && <p className="muted small">Elige primero la empresa para ver sus roles.</p>}
            {companyId && !roles.length && (
              <div className="stack" style={{ gap: 6 }}>
                <p className="muted small">Esta empresa todavía no tiene roles.</p>
                {ws.can('roles.create') ? (
                  <button type="button" className="btn btn--sm" disabled={creatingRoles} onClick={() => void createBaseRoles()}>
                    <Icon name="shield" /> {creatingRoles ? 'Creando…' : 'Crear roles base para esta empresa'}
                  </button>
                ) : (
                  <p className="muted small">Pide a un administrador que los cree en Roles y permisos.</p>
                )}
              </div>
            )}
          </fieldset>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Guardando…' : target ? 'Guardar cambios' : 'Crear usuario'}
          </button>
        </div>
      </form>
      {target && target._id !== user?.id && ws.can('users.update') && (
        <section className="stack" aria-label="Sesiones del usuario">
          <h3>Sesiones</h3>
          <p className="muted small">Puede tener la sesión abierta en varios dispositivos (web y teléfono). Ciérralas todas si perdió un dispositivo o compartió su contraseña.</p>
          <div>
            <button
              type="button"
              className="btn btn--sm"
              onClick={async () => {
                try {
                  await api('/users/' + target._id + '/sessions/revoke', { method: 'POST' });
                  await onSaved('Se cerraron todas las sesiones de ' + target.username + '.');
                } catch (e) {
                  setError(errorText(e, 'No fue posible cerrar sus sesiones.'));
                }
              }}
            >
              <Icon name="logout" /> Cerrar todas sus sesiones
            </button>
          </div>
        </section>
      )}
      {target && target._id !== user?.id && (
        <RecordLifecycle
          base={`/users/${target._id}`}
          noun="usuario"
          record={{ name: target.username, isActive: target.isActive }}
          canArchive={false}
          canDelete={ws.can('users.delete')}
          onDone={onSaved}
          hint="Para quitarle el acceso usa «Desactivar» en la lista: conserva su historial. Solo se puede eliminar una cuenta sin ventas, compras, movimientos ni fotografías registradas a su nombre, y nunca al último administrador."
          blockedAdvice="Desactívalo para quitarle el acceso y conservar quién hizo cada operación."
        />
      )}
    </Drawer>
  );
};
