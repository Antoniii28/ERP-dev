import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiGet, ApiError, can as canUser, type MobileUser } from '../lib/api';

export type Choice = { _id: string; name: string; companyId?: string };
type Workspace = {
  user: MobileUser;
  companyId: string;
  companyName: string;
  branches: Choice[];
  customers: Choice[];
  branchId: string;
  setBranchId: (id: string) => void;
  can: (permission: string) => boolean;
  canAny: (permissions: string[]) => boolean;
  /** Último error de conectividad conocido (para el aviso global). */
  offline: boolean;
  setOffline: (v: boolean) => void;
  reportError: (error: unknown) => string;
  reload: () => Promise<void>;
};
const Ctx = createContext<Workspace | null>(null);

export const WorkspaceProvider = ({
  user,
  onUnauthorized,
  children,
}: {
  user: MobileUser;
  onUnauthorized: () => void;
  children: ReactNode;
}) => {
  const [companies, setCompanies] = useState<Choice[]>([]);
  const [branches, setBranches] = useState<Choice[]>([]);
  const [customers, setCustomers] = useState<Choice[]>([]);
  const [branchId, setBranchId] = useState('');
  const [offline, setOffline] = useState(false);
  const companyId = user.companyId ?? companies[0]?._id ?? '';
  const reportError = useCallback(
    (error: unknown) => {
      if (error instanceof ApiError) {
        if (error.code === 'unauthorized') onUnauthorized();
        if (error.code === 'offline' || error.code === 'timeout') setOffline(true);
        return error.message;
      }
      return error instanceof Error ? error.message : 'Ocurrió un problema inesperado.';
    },
    [onUnauthorized],
  );
  const reload = useCallback(async () => {
    try {
      const data = await apiGet<{ companies: Choice[]; branches: Choice[]; customers?: Choice[] }>('/operations/lookups');
      setCompanies(data.companies ?? []);
      setBranches(data.branches ?? []);
      setCustomers(data.customers ?? []);
      setOffline(false);
    } catch (error) {
      reportError(error);
    }
  }, [reportError]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const scopedBranches = useMemo(() => branches.filter((b) => !companyId || b.companyId === companyId), [branches, companyId]);
  useEffect(() => {
    if (!branchId && scopedBranches.length === 1) setBranchId(scopedBranches[0]!._id);
  }, [branchId, scopedBranches]);
  const value = useMemo<Workspace>(
    () => ({
      user,
      companyId,
      companyName: companies.find((x) => x._id === companyId)?.name ?? '',
      branches: scopedBranches,
      customers: customers.filter((x) => !companyId || x.companyId === companyId),
      branchId,
      setBranchId,
      can: (p) => canUser(user, p),
      canAny: (ps) => ps.some((p) => canUser(user, p)),
      offline,
      setOffline,
      reportError,
      reload,
    }),
    [user, companyId, companies, scopedBranches, customers, branchId, offline, reportError, reload],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};
export const useWorkspace = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useWorkspace fuera de WorkspaceProvider');
  return v;
};
