import { useState, useCallback, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { AppHeader } from './AppHeader';
import { PageContainer } from './PageContainer';
import { Sidebar } from './Sidebar';
export const AppShell = () => {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() =>
      document.querySelector<HTMLButtonElement>('[aria-label="Abrir navegación"]')?.focus(),
    );
  }, []);
  useEffect(() => {
    if (!open) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [open]);
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Saltar al contenido
      </a>
      <Sidebar open={open} onClose={close} />
      <div className="workspace" inert={open}>
        <AppHeader onMenu={() => setOpen(true)} />
        <PageContainer>
          <Outlet />
        </PageContainer>
      </div>
    </div>
  );
};
