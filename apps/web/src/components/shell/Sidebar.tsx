import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { BrandLogo } from '../BrandLogo';
import { Icon } from '../ui/Icon';
import { navigation, hasAccess } from './navigation';
import { ScopeSelector } from './ScopeSelector';

export const Sidebar = ({
  open,
  mobile,
  collapsed,
  onClose,
  onToggleCollapse,
  onSearch,
}: {
  open: boolean;
  mobile: boolean;
  collapsed: boolean;
  onClose: () => void;
  onToggleCollapse: () => void;
  onSearch: () => void;
}) => {
  const { user } = useAuth();
  const location = useLocation();
  const permissions = user?.roles.flatMap((r) => r.permissions) ?? [];
  const aside = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    aside.current?.querySelector<HTMLElement>('a,button')?.focus();
  }, [open]);
  return (
    <>
      {mobile && open && <button className="side-scrim" aria-label="Cerrar navegación" tabIndex={-1} onClick={onClose} />}
      <aside
        ref={aside}
        className={'side' + (open ? ' is-open' : '')}
        aria-label="Navegación principal"
        inert={mobile && !open}
        onKeyDown={(e) => {
          if (!mobile || !open) return;
          if (e.key === 'Escape') onClose();
          if (e.key === 'Tab') {
            const items = aside.current?.querySelectorAll<HTMLElement>('a,button');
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
        <div className="side__brand">
          <BrandLogo />
          <button className="btn btn--ghost btn--icon btn--sm side__close" onClick={onClose} aria-label="Cerrar navegación">
            <Icon name="x" />
          </button>
        </div>
        <div className="side__search">
          <button onClick={onSearch} aria-label="Buscar módulo o acción" title="Buscar (Ctrl+K)">
            <Icon name="search" />
            <span>Buscar…</span>
            <kbd>Ctrl K</kbd>
          </button>
        </div>
        {mobile && <ScopeSelector className="side__scope" />}
        <nav className="side__nav">
          {navigation.map((group) => {
            const items = group.items.filter((i) => hasAccess(permissions, i));
            return items.length ? (
              <div className="nav-group" key={group.label} role="group" aria-label={group.label}>
                <span className="nav-group__label">{group.label}</span>
                {items.map((item) => {
                  const active = location.pathname === item.to || item.also?.includes(location.pathname);
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      title={collapsed ? item.label : undefined}
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                      onClick={mobile ? onClose : undefined}
                      className={'nav-link' + (active ? ' active' : '')}
                    >
                      <Icon name={item.icon} />
                      <span className="nav-link__label">{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            ) : null;
          })}
        </nav>
        {!mobile && (
          <div className="side__foot">
            <button
              className="btn btn--ghost btn--sm side__collapse"
              onClick={onToggleCollapse}
              aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'}
              aria-expanded={!collapsed}
            >
              <Icon name="sidebar" />
              <span className="side__label">{collapsed ? 'Expandir' : 'Contraer menú'}</span>
            </button>
          </div>
        )}
      </aside>
    </>
  );
};
