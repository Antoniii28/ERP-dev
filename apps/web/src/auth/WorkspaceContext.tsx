import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';

export type Choice = { _id: string; name: string; companyId?: string; code?: string };
type Lookups = { companies: Choice[]; branches: Choice[]; customers: Choice[]; suppliers: Choice[] };
type Workspace = {
  /** Empresa activa: la asignada al usuario o la elegida por un administrador de plataforma. */
  companyId: string;
  setCompanyId: (id: string) => void;
  /** Sucursal de trabajo ('' = todas, cuando la pantalla lo admite). */
  branchId: string;
  setBranchId: (id: string) => void;
  companies: Choice[];
  branches: Choice[];
  customers: Choice[];
  suppliers: Choice[];
  companyName: string;
  branchName: string;
  ready: boolean;
  reload: () => Promise<void>;
  can: (permission: string) => boolean;
  canAny: (permissions: string[]) => boolean;
};
const WorkspaceContext = createContext<Workspace | null>(null);
const read = (k: string) => {
  try {
    return localStorage.getItem(k) ?? '';
  } catch {
    return '';
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* almacenamiento no disponible: se conserva solo en memoria */
  }
};

export const WorkspaceProvider = ({ children }: { children: ReactNode }) => {
  const { api, user } = useAuth();
  const permissions = useMemo(() => user?.roles.flatMap((r) => r.permissions) ?? [], [user]);
  const can = useCallback(
    (p: string) => permissions.includes('*') || permissions.includes(p),
    [permissions],
  );
  const canAny = useCallback((ps: string[]) => ps.some(can), [can]);
  const [lookups, setLookups] = useState<Lookups>({
    companies: [],
    branches: [],
    customers: [],
    suppliers: [],
  });
  const [ready, setReady] = useState(false);
  const storeKey = 'jafora.workspace.' + (user?.id ?? 'anon');
  const [companyId, setCompanyState] = useState(user?.companyId ?? read(storeKey + '.company'));
  const [branchId, setBranchState] = useState(read(storeKey + '.branch'));

  const reload = useCallback(async () => {
    try {
      const data = await api<Lookups>('/operations/lookups').catch(async () => ({
        customers: [],
        suppliers: [],
        ...(await api<{ companies: Choice[]; branches: Choice[] }>('/reports/lookups')),
      }));
      setLookups({
        companies: data.companies ?? [],
        branches: (data.branches ?? []).filter((b) => (b as { isActive?: boolean }).isActive !== false),
        customers: data.customers ?? [],
        suppliers: data.suppliers ?? [],
      });
    } catch {
      /* sin catálogos accesibles: las pantallas muestran su propio estado */
    } finally {
      setReady(true);
    }
  }, [api]);
  useEffect(() => {
    void reload();
  }, [reload]);

  // Ajustar la empresa por omisión cuando no hay asignación fija.
  useEffect(() => {
    if (user?.companyId) {
      if (companyId !== user.companyId) setCompanyState(user.companyId);
      return;
    }
    if (ready && lookups.companies.length && !lookups.companies.some((c) => c._id === companyId))
      setCompanyState(lookups.companies[0]!._id);
  }, [user, ready, lookups.companies, companyId]);

  const branches = useMemo(
    () => lookups.branches.filter((b) => !companyId || b.companyId === companyId),
    [lookups.branches, companyId],
  );
  useEffect(() => {
    if (ready && branchId && !branches.some((b) => b._id === branchId)) setBranchState('');
  }, [ready, branches, branchId]);

  const value = useMemo<Workspace>(
    () => ({
      companyId,
      setCompanyId: (id) => {
        setCompanyState(id);
        setBranchState('');
        write(storeKey + '.company', id);
        write(storeKey + '.branch', '');
      },
      branchId,
      setBranchId: (id) => {
        setBranchState(id);
        write(storeKey + '.branch', id);
      },
      companies: lookups.companies,
      branches,
      customers: lookups.customers.filter((c) => !companyId || c.companyId === companyId),
      suppliers: lookups.suppliers.filter((c) => !companyId || c.companyId === companyId),
      companyName: lookups.companies.find((c) => c._id === companyId)?.name ?? '',
      branchName: branches.find((b) => b._id === branchId)?.name ?? '',
      ready,
      reload,
      can,
      canAny,
    }),
    [companyId, branchId, lookups, branches, ready, reload, can, canAny, storeKey],
  );
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
};
export const useWorkspace = () => {
  const v = useContext(WorkspaceContext);
  if (!v) throw new Error('useWorkspace debe usarse dentro de WorkspaceProvider');
  return v;
};
