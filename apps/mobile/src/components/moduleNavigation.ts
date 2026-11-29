import type { MobileUser } from '../lib/api';

/** Navegación móvil por tareas: pestañas inferiores (Principal) y la sección «Más». */
export type MobileModule = {
  key: 'home' | 'sell' | 'catalog' | 'sales' | 'more' | 'customers' | 'purchases' | 'suppliers' | 'reports' | 'profile';
  name: string;
  group: 'Principal' | 'Más';
  detail: string;
  icon: string;
  permissions: readonly string[] | null;
};
export const mobileModules: readonly MobileModule[] = [
  { key: 'home', name: 'Inicio', group: 'Principal', detail: 'Resumen del negocio y alertas', icon: '⌂', permissions: null },
  { key: 'sell', name: 'Vender', group: 'Principal', detail: 'Venta rápida por talla y color', icon: '＋', permissions: ['sales.create'] },
  {
    key: 'catalog',
    name: 'Calzado',
    group: 'Principal',
    detail: 'Modelos, tallas y existencias por sucursal',
    icon: '▦',
    permissions: ['products.read', 'inventory.read', 'sales.create'],
  },
  { key: 'sales', name: 'Ventas', group: 'Principal', detail: 'Tickets del día y del periodo', icon: '≡', permissions: ['sales.read'] },
  { key: 'more', name: 'Más', group: 'Principal', detail: 'Clientes, compras, reportes y perfil', icon: '⋯', permissions: null },
  { key: 'customers', name: 'Clientes', group: 'Más', detail: 'Directorio de clientes', icon: '☺', permissions: ['customers.read'] },
  { key: 'purchases', name: 'Compras', group: 'Más', detail: 'Mercancía recibida y órdenes', icon: '⇩', permissions: ['purchases.read'] },
  { key: 'suppliers', name: 'Proveedores', group: 'Más', detail: 'Directorio de proveedores', icon: '⌂', permissions: ['suppliers.read'] },
  { key: 'reports', name: 'Reportes', group: 'Más', detail: 'Totales por periodo y sucursal', icon: '▤', permissions: ['reports.read'] },
  { key: 'profile', name: 'Mi cuenta', group: 'Más', detail: 'Sesión, permisos y conexión', icon: '◉', permissions: null },
];
export const modulesFor = (user: MobileUser) => {
  const p = new Set(user.roles.flatMap((r) => r.permissions));
  return mobileModules.filter((m) => !m.permissions || p.has('*') || m.permissions.some((x) => p.has(x)));
};
