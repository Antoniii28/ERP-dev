import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Icon, type IconName } from './Icon';
import { useWorkspace as useWorkspaceGuard } from '../../auth/WorkspaceContext';
export { Icon };
export type { IconName };

/* ---------- Formatos (es-MX) ---------- */
const mxn = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const mxn0 = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  maximumFractionDigits: 0,
});
const int = new Intl.NumberFormat('es-MX');
export const money = (n: number | undefined | null) => mxn.format(Number(n ?? 0));
export const moneyShort = (n: number) =>
  Math.abs(n) >= 100000
    ? new Intl.NumberFormat('es-MX', {
        style: 'currency',
        currency: 'MXN',
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(n)
    : mxn0.format(n);
export const number = (n: number | undefined | null) => int.format(Number(n ?? 0));
export const dateTime = (v: string | Date) =>
  new Date(v).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
export const dateShort = (v: string | Date) =>
  new Date(v).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
export const folio = (id: string) => id.slice(-6).toUpperCase();
/** «1 par» / «n pares» con formato numérico es-MX. */
export const pairs = (n: number) => int.format(n) + (n === 1 ? ' par' : ' pares');
/** Conteo con singular/plural: plural(1, 'venta') → «1 venta», plural(3, 'venta') → «3 ventas». */
export const plural = (n: number, one: string, many = one + 's') => int.format(n) + ' ' + (n === 1 ? one : many);
export const errorText = (e: unknown, fallback: string) => {
  const status = (e as { status?: number })?.status;
  if (status === 403) return 'No tienes permiso para realizar esta acción.';
  if (e instanceof TypeError) return 'No hay conexión con el servidor. Revisa tu red e inténtalo de nuevo.';
  return e instanceof Error && e.message ? e.message : fallback;
};

/* ---------- Estados de documentos ---------- */
const statusMap: Record<string, [string, string]> = {
  completed: ['Completada', 'success'],
  cancelled: ['Cancelada', 'danger'],
  ordered: ['Pendiente', 'warning'],
  partial: ['Parcial', 'info'],
  received: ['Recibida', 'success'],
  open: ['Abierto', 'warning'],
  done: ['Atendido', 'success'],
  active: ['Activo', 'success'],
  inactive: ['Inactivo', 'neutral'],
};
export const statusLabel = (s: string) => statusMap[s]?.[0] ?? s;
export const StatusBadge = ({ status }: { status: string }) => {
  const [label, tone] = statusMap[status] ?? [status, 'neutral'];
  return <span className={'badge badge--' + tone}>{label}</span>;
};
export const Badge = ({
  tone = 'neutral',
  children,
  plain,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  children: ReactNode;
  plain?: boolean;
}) => <span className={'badge badge--' + tone + (plain ? ' badge--plain' : '')}>{children}</span>;
export const StockPill = ({ quantity, min }: { quantity: number; min: number }) => (
  <span
    className={
      'stock-pill' + (quantity <= 0 ? ' stock-pill--out' : quantity <= min ? ' stock-pill--low' : '')
    }
    title={quantity <= 0 ? 'Agotado' : quantity <= min ? 'Por debajo del mínimo' : 'Disponible'}
  >
    {quantity}
  </span>
);

/* ---------- Layout ---------- */
export const PageHead = ({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) => (
  <header className="page-head">
    <div className="page-head__title">
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
    {children}
    {actions && <div className="page-head__actions">{actions}</div>}
  </header>
);
export const Card = ({
  title,
  subtitle,
  actions,
  children,
  flush,
  className,
  footer,
  id,
  labelledRegion,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  flush?: boolean;
  className?: string;
  footer?: ReactNode;
  id?: string;
  labelledRegion?: boolean;
}) => {
  const headingId = id ? id + '-title' : undefined;
  return (
    <section
      className={'card ' + (className ?? '')}
      id={id}
      aria-labelledby={labelledRegion ? headingId : undefined}
    >
      {(title || actions) && (
        <div className="card__head">
          <div style={{ minWidth: 0 }}>
            {title && <h2 id={headingId}>{title}</h2>}
            {subtitle && <div className="muted small">{subtitle}</div>}
          </div>
          {actions && <div className="btn-group">{actions}</div>}
        </div>
      )}
      <div className={'card__body' + (flush ? ' card__body--flush' : '')}>{children}</div>
      {footer && <div className="card__foot">{footer}</div>}
    </section>
  );
};

/* ---------- Feedback ---------- */
export const Alert = ({
  tone = 'info',
  title,
  children,
  action,
}: {
  tone?: 'info' | 'error' | 'success' | 'warning';
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}) => (
  <div
    className={'alert alert--' + tone}
    role={tone === 'error' ? 'alert' : 'status'}
  >
    <Icon
      name={
        tone === 'error' ? 'alert' : tone === 'success' ? 'checkCircle' : tone === 'warning' ? 'alert' : 'info'
      }
    />
    <div className="alert__body">
      {title && <div className="alert__title">{title}</div>}
      {children}
    </div>
    {action}
  </div>
);
export const Empty = ({
  icon = 'inbox',
  title,
  children,
  action,
  compact,
}: {
  icon?: IconName;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) => (
  <div className={'empty' + (compact ? ' empty--compact' : '')}>
    <span className="empty__icon">
      <Icon name={icon} className="icon--lg" />
    </span>
    <h3>{title}</h3>
    {children && <div>{children}</div>}
    {action && <div style={{ marginTop: 6 }}>{action}</div>}
  </div>
);
export const Loading = ({ label = 'Cargando…' }: { label?: string }) => (
  <div className="loading" role="status">
    <span className="spinner" aria-hidden="true" />
    {label}
  </div>
);
export const SkeletonRows = ({ rows = 5 }: { rows?: number }) => (
  <div className="stack-sm" aria-hidden="true" style={{ padding: 16 }}>
    {Array.from({ length: rows }, (_, i) => (
      <div className="skeleton" key={i} style={{ height: 20, width: 100 - ((i * 13) % 40) + '%' }} />
    ))}
  </div>
);
export const NoAccess = ({ title }: { title: string }) => (
  <div className="page">
    <PageHead title={title} />
    <div className="card">
      <Empty icon="shield" title="Sin acceso">
        <p>No tienes permisos para este módulo.</p>
        <p className="small">Si lo necesitas, solicita el permiso al administrador de tu empresa.</p>
      </Empty>
    </div>
  </div>
);

/* ---------- Drawer & confirm ---------- */
const useEscape = (onClose: () => void, active = true) => {
  useEffect(() => {
    if (!active) return;
    const handler = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose, active]);
};
const useFocusReturn = (ref: React.RefObject<HTMLElement | null>) => {
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>(
      '[data-autofocus],input:not([disabled]),select,textarea,button:not([disabled])',
    );
    first?.focus();
    return () => previous?.focus?.();
  }, [ref]);
};
export const Drawer = ({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide,
  label,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  label?: string;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useEscape(onClose);
  useFocusReturn(ref);
  return (
    <>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        className={'drawer' + (wide ? ' drawer--wide' : '')}
        role="dialog"
        aria-modal="true"
        aria-label={label ?? (typeof title === 'string' ? title : undefined)}
      >
        <div className="drawer__head">
          <div style={{ minWidth: 0 }}>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="btn btn--ghost btn--icon btn--sm" onClick={onClose} aria-label="Cerrar panel">
            <Icon name="x" />
          </button>
        </div>
        <div className="drawer__body">{children}</div>
        {footer && <div className="drawer__foot">{footer}</div>}
      </div>
    </>
  );
};
export const Dialog = ({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useEscape(onClose);
  useFocusReturn(ref);
  return (
    <>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div ref={ref} className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="drawer__head">
          <h2>{title}</h2>
          <button className="btn btn--ghost btn--icon btn--sm" onClick={onClose} aria-label="Cerrar">
            <Icon name="x" />
          </button>
        </div>
        <div className="drawer__body">{children}</div>
      </div>
    </>
  );
};

/* ---------- Toasts ---------- */
type Toast = { id: number; text: string; tone: 'success' | 'error' };
const ToastContext = createContext<(text: string, tone?: Toast['tone']) => void>(() => undefined);
export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast['tone'] = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toast-region" aria-live="polite">
        {toasts.map((t) => (
          <div className={'toast' + (t.tone === 'error' ? ' toast--error' : '')} key={t.id}>
            <Icon name={t.tone === 'error' ? 'alert' : 'checkCircle'} />
            <span style={{ flex: 1 }}>{t.text}</span>
            <button
              className="btn btn--ghost btn--icon"
              aria-label="Descartar aviso"
              onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}
            >
              <Icon name="x" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};
export const useToast = () => useContext(ToastContext);

/* ---------- Paginación ---------- */
export const Pager = ({
  page,
  pageSize,
  total,
  onPage,
  disabled,
  noun = 'registros',
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
  disabled?: boolean;
  noun?: string;
}) => {
  const from = total ? (page - 1) * pageSize + 1 : 0,
    to = Math.min(total, page * pageSize);
  return (
    <div className="pager">
      <span>
        {from}–{to} de {number(total)} {noun}
      </span>
      <div className="btn-group">
        <button
          className="btn btn--sm"
          disabled={disabled || page <= 1}
          onClick={() => onPage(page - 1)}
          aria-label="Página anterior"
        >
          <Icon name="chevronLeft" /> Anterior
        </button>
        <button
          className="btn btn--sm"
          disabled={disabled || to >= total}
          onClick={() => onPage(page + 1)}
          aria-label="Página siguiente"
        >
          Siguiente <Icon name="chevronRight" />
        </button>
      </div>
    </div>
  );
};

/* ---------- Búsqueda ---------- */
export const SearchInput = ({
  value,
  onChange,
  placeholder,
  label,
  autoFocus,
  inputRef,
  onKeyDown,
  shortcut,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
  autoFocus?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  shortcut?: string;
}) => (
  <label className="input-with-icon grow">
    <span className="sr-only">{label}</span>
    <Icon name="search" />
    <input
      ref={inputRef}
      type="search"
      value={value}
      placeholder={placeholder}
      autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      aria-label={label}
    />
    {shortcut && !value && <kbd className="hide-phone">{shortcut}</kbd>}
  </label>
);

export const useDebounced = <T,>(value: T, ms = 250) => {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
};

/* ---------- Color de calzado (muestra visual, no sustituye el texto) ---------- */
const swatches: Record<string, string> = {
  negro: '#1b1b1b',
  blanco: '#ffffff',
  arena: '#d8c3a0',
  cafe: '#6f4a2f',
  café: '#6f4a2f',
  miel: '#c58a3a',
  rojo: '#c0392b',
  azul: '#2456a6',
  marino: '#1d2a4d',
  gris: '#8a8f98',
  beige: '#e3d3b6',
  rosa: '#e7a1b0',
  verde: '#3b7a57',
  vino: '#6d1f2f',
  plata: '#c0c4cc',
  dorado: '#c9a227',
  hueso: '#efe8d8',
  camel: '#b8864b',
};
export const ColorDot = ({ color }: { color: string }) => (
  <span
    className="color-dot"
    aria-hidden="true"
    style={{ background: swatches[color.trim().toLocaleLowerCase()] ?? '#cfd6df' }}
  />
);

/** Guarda de ruta: aplica en la interfaz el mismo permiso que exige el servidor. */
export const RequirePermission = ({
  any,
  title,
  children,
}: {
  any: string[];
  title: string;
  children: ReactNode;
}) => {
  const ws = useWorkspaceGuard();
  return ws.canAny(any) ? <>{children}</> : <NoAccess title={title} />;
};
