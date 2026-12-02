/** Catálogo legible de permisos (los identificadores técnicos no cambian; solo se presentan en lenguaje claro). */
export type PermissionDef = { id: string; label: string; hint?: string; sensitive?: boolean };
export type PermissionGroup = { id: string; label: string; items: PermissionDef[] };

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    id: 'sales',
    label: 'Ventas',
    items: [
      { id: 'sales.read', label: 'Consultar ventas y comprobantes' },
      { id: 'sales.create', label: 'Vender en punto de venta' },
      { id: 'sales.return', label: 'Registrar devoluciones', sensitive: true },
      { id: 'sales.cancel', label: 'Cancelar ventas', hint: 'Revierte inventario y caja', sensitive: true },
    ],
  },
  {
    id: 'catalog',
    label: 'Catálogo de calzado',
    items: [
      { id: 'products.read', label: 'Consultar modelos, tallas y fotografías' },
      { id: 'products.create', label: 'Registrar modelos, variantes y fotografías' },
      { id: 'products.update', label: 'Editar precios, variantes y fotografías', hint: 'Incluye archivar y reactivar modelos, y eliminar fotografías' },
      { id: 'products.delete', label: 'Eliminar productos sin historial', hint: 'Solo si no tienen ventas, compras, movimientos ni existencias', sensitive: true },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventario',
    items: [
      { id: 'inventory.read', label: 'Consultar existencias y movimientos' },
      { id: 'inventory.update', label: 'Ajustar existencias', sensitive: true },
      { id: 'inventory.transfer', label: 'Transferir entre sucursales' },
    ],
  },
  {
    id: 'purchases',
    label: 'Compras',
    items: [
      { id: 'purchases.read', label: 'Consultar compras y órdenes' },
      { id: 'purchases.create', label: 'Crear compras y órdenes', hint: 'También permite ver costos' },
      { id: 'purchases.receive', label: 'Recibir mercancía' },
      { id: 'purchases.cancel', label: 'Cancelar compras', sensitive: true },
    ],
  },
  {
    id: 'parties',
    label: 'Clientes y proveedores',
    items: [
      { id: 'customers.read', label: 'Consultar clientes' },
      { id: 'customers.create', label: 'Registrar clientes' },
      { id: 'customers.update', label: 'Editar clientes', hint: 'Incluye archivar y reactivar' },
      { id: 'customers.delete', label: 'Eliminar clientes sin historial', hint: 'Solo sin ventas ni seguimientos', sensitive: true },
      { id: 'suppliers.read', label: 'Consultar proveedores' },
      { id: 'suppliers.create', label: 'Registrar proveedores' },
      { id: 'suppliers.update', label: 'Editar proveedores', hint: 'Incluye archivar y reactivar' },
      { id: 'suppliers.delete', label: 'Eliminar proveedores sin historial', hint: 'Solo sin compras ni órdenes', sensitive: true },
      { id: 'crm.read', label: 'Consultar seguimientos' },
      { id: 'crm.create', label: 'Registrar seguimientos' },
      { id: 'crm.update', label: 'Actualizar seguimientos' },
    ],
  },
  {
    id: 'finance',
    label: 'Finanzas y reportes',
    items: [
      { id: 'finance.read', label: 'Consultar movimientos de caja' },
      { id: 'finance.create', label: 'Registrar ingresos y gastos', sensitive: true },
      { id: 'reports.read', label: 'Ver indicadores y descargar reportes PDF' },
    ],
  },
  {
    id: 'admin',
    label: 'Administración',
    items: [
      { id: 'users.read', label: 'Consultar usuarios' },
      { id: 'users.create', label: 'Crear usuarios', sensitive: true },
      { id: 'users.update', label: 'Editar, activar y desactivar usuarios', sensitive: true },
      { id: 'users.delete', label: 'Eliminar usuarios sin actividad', hint: 'Solo cuentas sin ventas, compras ni movimientos; si no, se desactivan', sensitive: true },
      { id: 'roles.read', label: 'Consultar roles' },
      { id: 'roles.create', label: 'Crear roles', sensitive: true },
      { id: 'roles.update', label: 'Editar roles y permisos', sensitive: true },
      { id: 'companies.read', label: 'Consultar datos de la empresa' },
      { id: 'companies.update', label: 'Editar datos de la empresa', sensitive: true },
      { id: 'branches.read', label: 'Consultar sucursales' },
      { id: 'branches.create', label: 'Crear sucursales', sensitive: true },
      { id: 'branches.update', label: 'Editar sucursales', sensitive: true },
      { id: 'branches.delete', label: 'Eliminar sucursales sin historial', hint: 'Solo sin ventas, compras, movimientos ni existencias; si no, se desactivan', sensitive: true },
    ],
  },
];
export const KNOWN_PERMISSIONS = new Set(PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.id)));
export const permissionLabel = (id: string) =>
  id === '*' ? 'Acceso total de plataforma' : PERMISSION_GROUPS.flatMap((g) => g.items).find((i) => i.id === id)?.label ?? id;
/** Resumen por módulo: «Ventas (2/4)». */
export const permissionSummary = (ids: string[]) =>
  ids.includes('*')
    ? ['Acceso total']
    : PERMISSION_GROUPS.map((g) => [g.label, g.items.filter((i) => ids.includes(i.id)).length, g.items.length] as const)
        .filter(([, n]) => n > 0)
        .map(([label, n, total]) => (n === total ? label : `${label} (${n}/${total})`));
