import { expect, it } from 'vitest';
import { modulesFor, mobileModules } from '../../apps/mobile/src/components/moduleNavigation';
import type { MobileUser } from '../../apps/mobile/src/lib/api';
const user = (permissions: string[]): MobileUser => ({
  id: 'synthetic',
  username: 'seller',
  email: 'seller@example.invalid',
  isActive: true,
  roles: [{ name: 'Synthetic', permissions }],
});
it('prioritizes store tasks and excludes administration and buying from a seller without those permissions', () => {
  const modules = modulesFor(user(['sales.read', 'sales.create', 'inventory.read']));
  expect(modules.filter((m) => m.group === 'Principal').map((m) => m.name)).toEqual([
    'Inicio',
    'Vender',
    'Calzado',
    'Ventas',
    'Más',
  ]);
  expect(modules.some((m) => ['Compras', 'Proveedores', 'Clientes', 'Reportes'].includes(m.name))).toBe(false);
});
it('does not grant write or module access implicitly', () => {
  // Sin permisos solo quedan Inicio, Más y Mi cuenta (sin datos de negocio).
  expect(modulesFor(user([])).map((m) => m.key)).toEqual(['home', 'more', 'profile']);
  expect(modulesFor(user(['inventory.read'])).some((m) => m.key === 'sell')).toBe(false);
  expect(modulesFor(user(['*']))).toEqual(mobileModules);
});
