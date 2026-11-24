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
  const modules = modulesFor(user(['sales.read', 'inventory.read']));
  expect(modules.map((m) => m.name)).toEqual(['Existencias por sucursal', 'Ventas', 'Inventario']);
  expect(modules.some((m) => m.group === 'Administración')).toBe(false);
});
it('keeps compatibility modules for authorized users without granting implicit access', () => {
  expect(modulesFor(user([]))).toEqual([]);
  expect(modulesFor(user(['*']))).toEqual(mobileModules);
});
