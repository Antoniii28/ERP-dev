import { useWorkspace } from '../../auth/WorkspaceContext';
import { Icon } from '../ui/Icon';

/** Contexto de empresa/sucursal siempre visible en la barra superior. */
export const ScopeSelector = ({ className = 'top__context' }: { className?: string }) => {
  const ws = useWorkspace();
  if (!ws.ready || (!ws.companies.length && !ws.branches.length)) return null;
  return (
    <div className={className} title="Empresa y sucursal de trabajo">
      <Icon name="pin" />
      {ws.companies.length > 1 ? (
        <select
          aria-label="Empresa de trabajo"
          value={ws.companyId}
          onChange={(e) => ws.setCompanyId(e.target.value)}
          style={{ border: 0, height: 28, background: 'transparent', width: 'auto', maxWidth: 220, paddingLeft: 2 }}
        >
          {ws.companies.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name}
            </option>
          ))}
        </select>
      ) : (
        <strong className="truncate" style={{ maxWidth: 230 }} title={ws.companyName}>
          {ws.companyName}
        </strong>
      )}
      <span aria-hidden="true">·</span>
      <select
        aria-label="Sucursal de trabajo"
        value={ws.branchId}
        onChange={(e) => ws.setBranchId(e.target.value)}
        style={{ border: 0, height: 28, background: 'transparent', width: 'auto', maxWidth: 190, paddingLeft: 2 }}
      >
        <option value="">Todas las sucursales</option>
        {ws.branches.map((b) => (
          <option key={b._id} value={b._id}>
            {b.name}
          </option>
        ))}
      </select>
    </div>
  );
};

