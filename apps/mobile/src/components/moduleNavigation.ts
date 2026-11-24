import type { MobileUser } from '../lib/api';
export const mobileModules = [
  {
    name: 'Calzado y variantes',
    group: 'Operación de tienda',
    detail: 'Modelos, tallas, colores y precios',
    permission: 'products.read',
  },
  {
    name: 'Existencias por sucursal',
    group: 'Operación de tienda',
    detail: 'Stock y alertas por ubicación',
    permission: 'inventory.read',
  },
  {
    name: 'Ventas',
    group: 'Operación de tienda',
    detail: 'Consulta de ventas y devoluciones',
    permission: 'sales.read',
  },
  {
    name: 'Clientes',
    group: 'Contactos y compras',
    detail: 'Directorio de clientes',
    permission: 'customers.read',
  },
  {
    name: 'Compras',
    group: 'Contactos y compras',
    detail: 'Historial de mercancía recibida',
    permission: 'purchases.read',
  },
  {
    name: 'Proveedores',
    group: 'Contactos y compras',
    detail: 'Directorio de proveedores',
    permission: 'suppliers.read',
  },
  {
    name: 'Usuarios',
    group: 'Administración',
    detail: 'Usuarios autorizados de tu empresa',
    permission: 'users.read',
  },
  {
    name: 'Empresas',
    group: 'Administración',
    detail: 'Empresas autorizadas',
    permission: 'companies.read',
  },
  {
    name: 'Productos',
    group: 'Compatibilidad',
    detail: 'Productos anteriores',
    permission: 'products.read',
  },
  {
    name: 'Inventario',
    group: 'Compatibilidad',
    detail: 'Stock de productos anteriores',
    permission: 'inventory.read',
  },
] as const;
export const modulesFor = (user: MobileUser) => {
  const p = new Set(user.roles.flatMap((r) => r.permissions));
  return mobileModules.filter((m) => p.has('*') || p.has(m.permission));
};
