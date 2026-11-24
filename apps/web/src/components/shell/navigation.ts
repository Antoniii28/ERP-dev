export type NavigationItem = { to: string; label: string; icon: string; permissions?: string[] };
export const navigation: Array<{ label: string; items: NavigationItem[] }> = [
  {
    label: 'TU TIENDA',
    items: [
      { to: '/dashboard', label: 'Resumen', icon: '⌂' },
      {
        to: '/pos',
        label: 'Punto de venta',
        icon: '▣',
        permissions: ['sales.read', 'sales.create'],
      },
    ],
  },
  {
    label: 'OPERACIÓN',
    items: [
      {
        to: '/catalog',
        label: 'Catálogo de calzado',
        icon: '◇',
        permissions: ['products.read', 'products.create', 'products.update'],
      },
      {
        to: '/stock',
        label: 'Inventario',
        icon: '#',
        permissions: ['inventory.read', 'inventory.update', 'inventory.transfer'],
      },
      {
        to: '/purchases',
        label: 'Compras',
        icon: '↓',
        permissions: ['purchases.read', 'purchases.create'],
      },
      {
        to: '/purchase-orders',
        label: 'Órdenes y recepciones',
        icon: '↳',
        permissions: ['purchases.read', 'purchases.receive', 'purchases.create'],
      },
      {
        to: '/customers',
        label: 'Clientes',
        icon: '○',
        permissions: ['customers.read', 'customers.create', 'customers.update'],
      },
      {
        to: '/suppliers',
        label: 'Proveedores',
        icon: '↔',
        permissions: ['suppliers.read', 'suppliers.create', 'suppliers.update'],
      },
    ],
  },
  {
    label: 'CONTROL',
    items: [
      {
        to: '/finance',
        label: 'Finanzas',
        icon: '$',
        permissions: ['finance.read', 'finance.create'],
      },
      { to: '/reports', label: 'Reportes', icon: '▥', permissions: ['reports.read'] },
      { to: '/insights', label: 'Alertas y análisis', icon: '✦', permissions: ['reports.read'] },
      { to: '/crm', label: 'Seguimiento de clientes', icon: '◎', permissions: ['crm.read'] },
    ],
  },
  {
    label: 'ADMINISTRACIÓN',
    items: [
      {
        to: '/organizations',
        label: 'Empresa y sucursales',
        icon: '▦',
        permissions: ['companies.read', 'branches.read'],
      },
      { to: '/users', label: 'Usuarios', icon: '♙', permissions: ['users.read'] },
      { to: '/roles', label: 'Roles y permisos', icon: '◈', permissions: ['roles.read'] },
    ],
  },
];
export const hasAccess = (permissions: string[], item: NavigationItem) =>
  !item.permissions ||
  item.permissions.some((p) => permissions.includes('*') || permissions.includes(p));
