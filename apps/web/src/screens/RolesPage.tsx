import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../auth/WorkspaceContext';
import { Alert, Badge, Drawer, Empty, Icon, PageHead, SkeletonRows, errorText, useToast } from '../components/ui';
import { KNOWN_PERMISSIONS, PERMISSION_GROUPS, permissionLabel, permissionSummary } from './permissionCatalog';

type Role = {
  _id: string;
  name: string;
  description: string;
  permissions: string[];
  companyId?: string | null;
  isActive: boolean;
};
type Form = { name: string; description: string; permissions: string[]; companyId: string; isActive: boolean };
const empty: Form = { name: '', description: '', permissions: [], companyId: '', isActive: true };

export const RolesPage = () => {
  const { user, api } = useAuth();
  const ws = useWorkspace();
  const toast = useToast();
  const own = useMemo(() => user?.roles.flatMap((role) => role.permissions) ?? [], [user]);
  const canCreate = ws.can('roles.create');
  const canUpdate = ws.can('roles.update');
  const platform = !user?.companyId && own.includes('*');
  const [roles, setRoles] = useState<Role[]>([]);
  const [companies, setCompanies] = useState<{ _id: string; name: string }[]>([]);
  const [editing, setEditing] = useState<Role | 'new' | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      setRoles(await api<Role[]>('/roles'));
      if (platform) setCompanies(await api<{ _id: string; name: string }[]>('/companies'));
    } catch (e) {
      setError(errorText(e, 'No fue posible cargar roles.'));
    } finally {
      setLoading(false);
    }
  }, [api, platform]);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <section className="page">
      <PageHead
        title="Roles y permisos"
        description="Define qué puede hacer cada puesto. Los permisos se comprueban en el servidor en cada operación."
        actions={
          canCreate && (
            <button className="btn btn--primary" onClick={() => setEditing('new')}>
              <Icon name="plus" /> Nuevo rol
            </button>
          )
        }
      />
      {error && <Alert tone="error">{error}</Alert>}
      <div className="card">
        {loading && !roles.length ? (
          <div className="card__body">
            <SkeletonRows rows={4} />
          </div>
        ) : roles.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Rol</th>
                  <th>Puede</th>
                  <th className="num hide-phone">Permisos</th>
                  <th>Estado</th>
                  {canUpdate && <th className="actions"><span className="sr-only">Acciones</span></th>}
                </tr>
              </thead>
              <tbody>
                {roles.map((role) => (
                  <tr key={role._id}>
                    <td>
                      <span className="table__primary">{role.name}</span>
                      <span className="table__sub">{role.description || (role.companyId ? 'Rol de la empresa' : 'Rol de plataforma')}</span>
                    </td>
                    <td>
                      <div className="chips">
                        {permissionSummary(role.permissions).map((s) => (
                          <span className="chip" key={s}>
                            {s}
                          </span>
                        ))}
                        {!role.permissions.length && <span className="muted small">Sin permisos</span>}
                      </div>
                    </td>
                    <td className="num hide-phone">{role.permissions.includes('*') ? 'Todos' : role.permissions.length}</td>
                    <td>{role.isActive ? <Badge tone="success">Activo</Badge> : <Badge>Inactivo</Badge>}</td>
                    {canUpdate && (
                      <td className="actions">
                        {!role.permissions.includes('*') && (
                          <button className="btn btn--ghost btn--sm" onClick={() => setEditing(role)} aria-label={'Editar rol ' + role.name}>
                            <Icon name="edit" /> Editar
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon="shield" title="No hay roles registrados">
            Crea un rol por puesto (por ejemplo, Vendedor o Encargado de inventario).
          </Empty>
        )}
      </div>
      {editing && (
        <RoleForm
          role={editing === 'new' ? null : editing}
          platform={platform}
          companies={companies}
          grantable={own}
          onClose={() => setEditing(null)}
          onSaved={async (msg) => {
            setEditing(null);
            toast(msg);
            await load();
          }}
        />
      )}
    </section>
  );
};

const RoleForm = ({
  role,
  platform,
  companies,
  grantable,
  onClose,
  onSaved,
}: {
  role: Role | null;
  platform: boolean;
  companies: { _id: string; name: string }[];
  grantable: string[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) => {
  const { api } = useAuth();
  const [form, setForm] = useState<Form>(
    role ? { name: role.name, description: role.description, permissions: role.permissions, companyId: role.companyId ?? '', isActive: role.isActive } : empty,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const all = grantable.includes('*');
  const mayGrant = (id: string) => all || grantable.includes(id);
  const unknown = form.permissions.filter((p) => !KNOWN_PERMISSIONS.has(p));
  const toggle = (id: string, on: boolean) =>
    setForm((f) => ({ ...f, permissions: on ? [...new Set([...f.permissions, id])] : f.permissions.filter((p) => p !== id) }));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await api(role ? '/roles/' + role._id : '/roles', {
        method: role ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name: form.name,
          description: form.description,
          permissions: form.permissions,
          ...(role ? { isActive: form.isActive } : {}),
          ...(platform && !role ? { companyId: form.companyId || null } : {}),
        }),
      });
      await onSaved(role ? 'Rol actualizado' : 'Rol creado');
    } catch (e) {
      setError(errorText(e, 'No fue posible guardar el rol.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Drawer wide title={role ? 'Editar rol' : 'Nuevo rol'} subtitle={role ? role.name : 'Elige las capacidades del puesto.'} onClose={onClose}>
      <form className="stack" aria-label="Rol" onSubmit={(e) => void submit(e)}>
        <div className="form-section">
          <span className="form-section__title">Datos del rol</span>
          {platform && !role && (
            <label className="field">
              <span>
                Empresa<span className="field__req" aria-hidden="true" />
              </span>
              <select required value={form.companyId} onChange={(e) => setForm({ ...form, companyId: e.target.value })}>
                <option value="">Selecciona empresa</option>
                {companies.map((company) => (
                  <option key={company._id} value={company._id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="form-grid form-grid--2">
            <label className="field">
              <span>
                Nombre del rol<span className="field__req" aria-hidden="true" />
              </span>
              <input required minLength={2} maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ej. Vendedor de piso" />
            </label>
            <label className="field">
              Descripción
              <input maxLength={240} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Ej. Atiende mostrador y cobra" />
            </label>
          </div>
          {role && (
            <label className="field--check">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Rol activo (los usuarios con un rol inactivo pierden estos permisos)
            </label>
          )}
        </div>
        <div className="form-section">
          <span className="form-section__title">Permisos · {form.permissions.length} seleccionados</span>
          <p className="muted small">Solo puedes otorgar permisos que tú mismo tienes. Los marcados con ⚠ afectan dinero, inventario o seguridad.</p>
          <div className="perm-groups">
            {PERMISSION_GROUPS.map((group) => {
              const ids = group.items.map((i) => i.id).filter(mayGrant);
              const on = ids.filter((id) => form.permissions.includes(id)).length;
              return (
                <fieldset key={group.id} className="perm-group">
                  <legend>
                    <label className="field--check">
                      <input
                        type="checkbox"
                        aria-label={'Todos los permisos de ' + group.label}
                        checked={ids.length > 0 && on === ids.length}
                        ref={(el) => {
                          if (el) el.indeterminate = on > 0 && on < ids.length;
                        }}
                        disabled={!ids.length}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            permissions: e.target.checked ? [...new Set([...f.permissions, ...ids])] : f.permissions.filter((p) => !ids.includes(p)),
                          }))
                        }
                      />
                      <strong>{group.label}</strong>
                    </label>
                  </legend>
                  {group.items.map((item) => (
                    <label key={item.id} className={'field--check perm' + (mayGrant(item.id) ? '' : ' is-disabled')} title={item.id}>
                      <input type="checkbox" checked={form.permissions.includes(item.id)} disabled={!mayGrant(item.id)} onChange={(e) => toggle(item.id, e.target.checked)} />
                      <span>
                        {item.label}
                        {item.sensitive && <span aria-label="sensible"> ⚠</span>}
                        {item.hint && <span className="muted small"> · {item.hint}</span>}
                      </span>
                    </label>
                  ))}
                </fieldset>
              );
            })}
            {unknown.length > 0 && (
              <fieldset className="perm-group">
                <legend>
                  <strong>Otros permisos asignados</strong>
                </legend>
                {unknown.map((id) => (
                  <label key={id} className="field--check perm">
                    <input type="checkbox" checked onChange={(e) => toggle(id, e.target.checked)} />
                    <span>{permissionLabel(id)}</span>
                  </label>
                ))}
              </fieldset>
            )}
          </div>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Guardando…' : role ? 'Guardar cambios' : 'Crear rol'}
          </button>
        </div>
      </form>
    </Drawer>
  );
};
