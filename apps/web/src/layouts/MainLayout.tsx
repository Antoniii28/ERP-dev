import { WorkspaceProvider } from '../auth/WorkspaceContext';
import { AppShell } from '../components/shell/AppShell';
import { ToastProvider } from '../components/ui';

/** Contenedor autenticado: contexto de empresa/sucursal, avisos y shell. */
export const MainLayout = () => (
  <WorkspaceProvider>
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  </WorkspaceProvider>
);
