import type { IconName } from '../ui/Icon';

export type NavigationItem = {
  to: string;
  label: string;
  icon: IconName;
  permissions?: string[];
  keywords?: string;
  /** Rutas adicionales que activan este elemento (pestañas internas). */
  also?: string[];
};
export type NavigationGroup = { label: string; items: NavigationItem[] };

export const navigation: NavigationGroup[] = [
  {
    label: 'Operación',
    items: [
      { to: '/dashboard', label: 'Inicio', icon: 'home', keywords: 'resumen tablero dashboard alertas' },
      {
        to: '/pos',
        label: 'Vender',
        icon: 'pos',
        permissions: ['sales.create'],
        keywords: 'punto de venta caja cobrar ticket',
      },
      {
        to: '/sales',
        label: 'Ventas',
        icon: 'receipt',
        permissions: ['sales.read'],
        keywords: 'historial tickets devoluciones cancelar',
      },
    ],
  },
  {
    label: 'Inventario',
    items: [
      {
        to: '/catalog',
        label: 'Calzado',
        icon: 'shoe',
        permissions: ['products.read', 'products.create', 'products.update'],
        keywords: 'catálogo modelos tallas colores variantes sku productos',
      },
      {
        to: '/stock',
        label: 'Existencias',
        icon: 'boxes',
        permissions: ['inventory.read', 'inventory.update', 'inventory.transfer'],
        keywords: 'inventario stock ajustes transferencias movimientos kardex',
      },
    ],
  },
  {
    label: 'Abastecimiento',
    items: [
      {
        to: '/purchases',
        label: 'Compras',
        icon: 'truck',
        permissions: ['purchases.read', 'purchases.create', 'purchases.receive'],
        keywords: 'órdenes recepciones mercancía entradas pedidos',
        also: ['/purchase-orders'],
      },
      {
        to: '/suppliers',
        label: 'Proveedores',
        icon: 'store',
        permissions: ['suppliers.read', 'suppliers.create', 'suppliers.update'],
      },
    ],
  },
  {
    label: 'Gestión',
    items: [
      {
        to: '/customers',
        label: 'Clientes',
        icon: 'users',
        permissions: ['customers.read', 'customers.create', 'customers.update', 'crm.read'],
        keywords: 'crm seguimiento contactos',
        also: ['/crm'],
      },
      {
        to: '/finance',
        label: 'Finanzas',
        icon: 'wallet',
        permissions: ['finance.read', 'finance.create'],
        keywords: 'ingresos egresos gastos caja flujo',
      },
      {
        to: '/reports',
        label: 'Reportes',
        icon: 'report',
        permissions: ['reports.read'],
        keywords: 'pdf exportar análisis alertas',
        also: ['/insights'],
      },
    ],
  },
  {
    label: 'Administración',
    items: [
      {
        to: '/organizations',
        label: 'Empresa y sucursales',
        icon: 'pin',
        permissions: ['companies.read', 'branches.read'],
        keywords: 'tiendas configuración',
      },
      { to: '/users', label: 'Usuarios', icon: 'user', permissions: ['users.read'] },
      {
        to: '/roles',
        label: 'Roles y permisos',
        icon: 'shield',
        permissions: ['roles.read'],
        keywords: 'seguridad accesos',
      },
    ],
  },
];

/** Rutas de compatibilidad: se conservan, pero no compiten en el menú principal. */
export const legacyRoutes: Array<NavigationItem> = [
  {
    to: '/operations',
    label: 'Registro anterior de productos y contactos',
    icon: 'history',
    permissions: ['products.read', 'customers.read', 'suppliers.read', 'inventory.read'],
  },
  {
    to: '/commercial',
    label: 'Registro comercial anterior',
    icon: 'history',
    permissions: ['sales.read', 'purchases.read', 'finance.read'],
  },
];

export const hasAccess = (permissions: string[], item: NavigationItem) =>
  !item.permissions ||
  item.permissions.some((p) => permissions.includes('*') || permissions.includes(p));

export const findItem = (pathname: string) =>
  navigation
    .flatMap((g) => g.items.map((i) => ({ ...i, group: g.label })))
    .find((i) => pathname === i.to || i.also?.includes(pathname)) ??
  legacyRoutes.map((i) => ({ ...i, group: 'Compatibilidad' })).find((i) => i.to === pathname);
