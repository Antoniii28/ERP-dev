import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useWorkspace } from '../../auth/WorkspaceContext';
import { Icon } from '../ui/Icon';
import { useToast } from '../ui';
import { findItem, hasAccess, legacyRoutes, navigation } from './navigation';
import { Sidebar } from './Sidebar';
import { ScopeSelector } from './ScopeSelector';

const useMedia = (query: string) => {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const changed = () => setMatch(m.matches);
    m.addEventListener('change', changed);
    return () => m.removeEventListener('change', changed);
  }, [query]);
  return match;
};
const readCollapsed = () => {
  try {
    return localStorage.getItem('jafora.sidebar.collapsed') === '1';
  } catch {
    return false;
  }
};

const UserMenu = () => {
  const { user, logout, api } = useAuth();
  const toast = useToast();
  // Varias sesiones por cuenta: desde aquí se cierran las de otros navegadores o del teléfono.
  const closeOthers = async () => {
    setOpen(false);
    try {
      const r = await api<{ revoked: number }>('/auth/sessions/revoke-others', { method: 'POST' });
      toast(r.revoked === 1 ? 'Se cerró 1 sesión en otro dispositivo.' : `Se cerraron ${r.revoked} sesiones en otros dispositivos.`);
    } catch {
      toast('No fue posible cerrar las otras sesiones.', 'error');
    }
  };
  const ws = useWorkspace();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const permissions = user?.roles.flatMap((r) => r.permissions) ?? [];
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const name = user?.firstName ? user.firstName + ' ' + (user.lastName ?? '') : user?.username ?? 'Usuario';
  const role = user?.roles.map((r) => r.name).join(', ') || 'Sin rol';
  return (
    <div className="user-menu" ref={ref}>
      <button aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} aria-label={'Cuenta de ' + name}>
        <span className="avatar" aria-hidden="true">
          {name.trim().slice(0, 1).toUpperCase()}
        </span>
        <span className="user-menu__name">
          <strong className="truncate" style={{ maxWidth: 140 }}>
            {name}
          </strong>
          <span className="truncate" style={{ maxWidth: 140 }}>
            {role}
          </span>
        </span>
        <Icon name="chevronDown" />
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu__head">
            <strong>{name}</strong>
            {user?.email}
            {ws.companyName && <div>{ws.companyName}</div>}
          </div>
          {legacyRoutes
            .filter((r) => hasAccess(permissions, r))
            .map((r) => (
              <NavLink key={r.to} to={r.to} className="menu__item" role="menuitem" onClick={() => setOpen(false)}>
                <Icon name={r.icon} /> {r.label}
              </NavLink>
            ))}
          <button className="menu__item" role="menuitem" onClick={() => void closeOthers()}>
            <Icon name="shield" /> Cerrar sesión en otros dispositivos
          </button>
          <button className="menu__item" role="menuitem" onClick={() => void logout()}>
            <Icon name="logout" /> Cerrar sesión
          </button>
        </div>
      )}
    </div>
  );
};

type Command = { label: string; to: string; group: string; hint?: string };
const CommandPalette = ({ onClose }: { onClose: () => void }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const permissions = user?.roles.flatMap((r) => r.permissions) ?? [];
  const can = (p: string) => permissions.includes('*') || permissions.includes(p);
  const [q, setQ] = useState('');
  const [index, setIndex] = useState(0);
  const commands = useMemo<Command[]>(() => {
    const actions: Command[] = [
      ...(can('sales.create') ? [{ label: 'Nueva venta', to: '/pos', group: 'Acciones', hint: 'F2' }] : []),
      ...(can('purchases.create')
        ? [
            { label: 'Registrar compra recibida', to: '/purchases?nuevo=recepcion', group: 'Acciones' },
            { label: 'Crear orden de compra', to: '/purchases?nuevo=orden', group: 'Acciones' },
          ]
        : []),
      ...(can('products.create') ? [{ label: 'Agregar modelo de calzado', to: '/catalog?nuevo=1', group: 'Acciones' }] : []),
      ...(can('inventory.update') ? [{ label: 'Ajustar existencias', to: '/stock', group: 'Acciones' }] : []),
      ...(can('reports.read') ? [{ label: 'Generar reporte PDF', to: '/reports', group: 'Acciones' }] : []),
    ];
    const modules = navigation.flatMap((g) =>
      g.items
        .filter((i) => hasAccess(permissions, i))
        .map((i) => ({ label: i.label, to: i.to, group: 'Ir a', hint: g.label + (i.keywords ? ' ' + i.keywords : '') })),
    );
    return [...actions, ...modules];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);
  const term = q.trim().toLocaleLowerCase();
  const results = commands.filter(
    (c) => !term || (c.label + ' ' + (c.hint ?? '')).toLocaleLowerCase().includes(term),
  );
  const go = (c?: Command) => {
    if (!c) return;
    onClose();
    navigate(c.to);
  };
  return (
    <>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div className="palette" role="dialog" aria-modal="true" aria-label="Buscar módulo o acción">
        <div className="palette__input">
          <Icon name="search" />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-label="Buscar módulo o acción"
            placeholder="¿Qué necesitas hacer? Ej. venta, existencias, reporte…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setIndex((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') go(results[index]);
              else if (e.key === 'Escape') onClose();
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="palette__list" id="palette-list" role="listbox">
          {!results.length && <div className="empty empty--compact">Sin resultados para “{q}”.</div>}
          {['Acciones', 'Ir a'].map((group) => {
            const items = results.filter((r) => r.group === group);
            return items.length ? (
              <div key={group}>
                <div className="palette__group">{group}</div>
                {items.map((c) => {
                  const i = results.indexOf(c);
                  return (
                    <button
                      key={c.label}
                      role="option"
                      aria-selected={i === index}
                      className="palette__item"
                      onMouseEnter={() => setIndex(i)}
                      onClick={() => go(c)}
                    >
                      <Icon name={group === 'Acciones' ? 'arrowRight' : 'chevronRight'} />
                      {c.label}
                      {c.group === 'Acciones' && c.hint && <small>{c.hint}</small>}
                    </button>
                  );
                })}
              </div>
            ) : null;
          })}
        </div>
      </div>
    </>
  );
};

const BottomNav = ({ onMore }: { onMore: () => void }) => {
  const ws = useWorkspace();
  const items = [
    { to: '/dashboard', label: 'Inicio', icon: 'home' as const, ok: true },
    { to: '/pos', label: 'Vender', icon: 'pos' as const, ok: ws.can('sales.create') },
    { to: '/catalog', label: 'Calzado', icon: 'shoe' as const, ok: ws.canAny(['products.read', 'products.create']) },
    { to: '/stock', label: 'Existencias', icon: 'boxes' as const, ok: ws.canAny(['inventory.read', 'inventory.update']) },
  ].filter((i) => i.ok);
  return (
    <nav className="bottom-nav" aria-label="Accesos principales">
      {items.map((i) => (
        <NavLink key={i.to} to={i.to} className={({ isActive }) => (isActive ? 'active' : '')}>
          <Icon name={i.icon} />
          {i.label}
        </NavLink>
      ))}
      <button onClick={onMore} aria-label="Más opciones">
        <Icon name="menu" />
        Más
      </button>
    </nav>
  );
};

export const AppShell = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const mobile = useMedia('(max-width: 760px)');
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const current = findItem(location.pathname);
  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() =>
      document.querySelector<HTMLButtonElement>('.top__menu')?.focus(),
    );
  }, []);
  useEffect(() => {
    document.title = (current ? current.label + ' · ' : '') + 'JAFORA ERP';
  }, [current]);
  useEffect(() => {
    if (!open || !mobile) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [open, mobile]);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (e.key === 'F2') {
        const can = user?.roles.some((r) => r.permissions.includes('*') || r.permissions.includes('sales.create'));
        if (can) {
          e.preventDefault();
          navigate('/pos');
        }
      }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [navigate, user]);
  const toggleCollapse = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem('jafora.sidebar.collapsed', c ? '0' : '1');
      } catch {
        /* preferencia solo en memoria */
      }
      return !c;
    });
  };
  return (
    <div className={'app' + (collapsed && !mobile ? ' is-collapsed' : '')}>
      <a className="skip-link" href="#main-content">
        Saltar al contenido
      </a>
      <Sidebar
        open={open}
        mobile={mobile}
        collapsed={collapsed}
        onClose={close}
        onToggleCollapse={toggleCollapse}
        onSearch={() => {
          setOpen(false);
          setPalette(true);
        }}
      />
      <div className="main-col" inert={mobile && open}>
        <header className="top">
          <button className="btn btn--ghost btn--icon top__menu" onClick={() => setOpen(true)} aria-label="Abrir navegación">
            <Icon name="menu" />
          </button>
          <nav className="crumbs" aria-label="Ubicación">
            {current && <span className="hide-phone">{current.group}</span>}
            {current && (
              <Icon name="chevronRight" className="hide-phone" />
            )}
            <strong className="truncate">{current?.label ?? 'JAFORA'}</strong>
          </nav>
          <div className="top__spacer" />
          <ScopeSelector />
          <button className="btn btn--ghost btn--icon show-phone" aria-label="Buscar módulo o acción" onClick={() => setPalette(true)}>
            <Icon name="search" />
          </button>
          <UserMenu />
        </header>
        <main className="main" id="main-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
      {mobile && <BottomNav onMore={() => setOpen(true)} />}
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
    </div>
  );
};
