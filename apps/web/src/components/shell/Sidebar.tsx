import { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { BrandLogo } from '../BrandLogo';
import { navigation, hasAccess } from './navigation';
export const Sidebar = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const { user, logout } = useAuth();
  const [search, setSearch] = useState('');
  const permissions = user?.roles.flatMap((r) => r.permissions) ?? [];
  const aside = useRef<HTMLElement>(null);
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width:800px)').matches);
  useEffect(() => {
    const m = window.matchMedia('(max-width:800px)');
    const changed = () => setMobile(m.matches);
    m.addEventListener('change', changed);
    return () => m.removeEventListener('change', changed);
  }, []);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    aside.current?.querySelector<HTMLElement>('button')?.focus();
    return () => previous?.focus();
  }, [open]);
  const can = (p: string) => permissions.includes('*') || permissions.includes(p);
  return (
    <>
      <button
        className={'sidebar-backdrop ' + (open ? 'is-open' : '')}
        onClick={onClose}
        aria-label="Cerrar navegación"
        tabIndex={-1}
        aria-hidden={!open}
      />
      <aside
        ref={aside}
        className={'sidebar ' + (open ? 'is-open' : '')}
        aria-label="Navegación principal"
        inert={mobile && !open}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === 'Escape') {
            onClose();
            return;
          }
          if (e.key === 'Tab') {
            const items = aside.current?.querySelectorAll<HTMLElement>('a,button,input');
            const first = items?.[0],
              last = items?.[items.length - 1];
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last?.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <div className="sidebar__brand">
          <BrandLogo />
          <button
            className="icon-button sidebar__close"
            onClick={onClose}
            aria-label="Cerrar navegación"
          >
            ×
          </button>
        </div>
        <label className="nav-search">
          <span className="sr-only">Buscar módulo</span>
          <input
            placeholder="Buscar módulo…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <nav>
          {navigation.map((group) => {
            const items = group.items.filter(
              (i) =>
                hasAccess(permissions, i) &&
                i.label.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
            );
            return items.length ? (
              <div className="nav-group" key={group.label}>
                <span className="nav-group__label">{group.label}</span>
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={item.label}
                    aria-label={item.label}
                    onClick={onClose}
                    className={({ isActive }) => 'nav-item ' + (isActive ? 'active' : '')}
                  >
                    <span className="nav-item__icon" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            ) : null;
          })}
          <details className="compat-nav">
            <summary>Herramientas anteriores</summary>
            {(can('products.read') ||
              can('customers.read') ||
              can('suppliers.read') ||
              can('inventory.read')) && (
              <NavLink to="/operations" onClick={onClose}>
                Productos y contactos anteriores
              </NavLink>
            )}
            {(can('sales.read') || can('purchases.read') || can('finance.read')) && (
              <NavLink to="/commercial" onClick={onClose}>
                Registro comercial anterior
              </NavLink>
            )}
          </details>
        </nav>
        <div className="sidebar__footer">
          <span className="sidebar__identity">{user?.email}</span>
          <button onClick={() => void logout()}>Cerrar sesión</button>
        </div>
      </aside>
    </>
  );
};
