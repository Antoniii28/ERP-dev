import { describe, expect, it } from 'vitest';
import { addDays, isValidTimezone, localDay, offsetMs, zonedDayStart } from '../../apps/api/src/services/timeService.js';

const MX = 'America/Mexico_City';

describe('zona horaria del negocio', () => {
  it('el día local de Ciudad de México empieza a las 06:00 UTC (sin horario de verano desde 2022)', () => {
    expect(zonedDayStart('2026-11-26', MX).toISOString()).toBe('2026-11-26T06:00:00.000Z');
    expect(offsetMs(Date.UTC(2026, 10, 26, 12), MX)).toBe(-6 * 3600000);
  });
  it('una venta a las 23:40 y otra a las 00:20 (hora local) caen en días distintos', () => {
    expect(localDay('2026-11-26T05:40:00Z', MX)).toBe('2026-11-25');
    expect(localDay('2026-11-26T06:20:00Z', MX)).toBe('2026-11-26');
    // En UTC ambas serían del 26: el error que se corrigió (H-17).
    expect(new Date('2026-11-26T05:40:00Z').toISOString().slice(0, 10)).toBe('2026-11-26');
  });
  it('respeta el horario de verano en zonas que lo usan (sin desplazamientos fijos)', () => {
    expect(zonedDayStart('2026-07-01', 'America/Tijuana').toISOString()).toBe('2026-07-01T07:00:00.000Z');
    expect(zonedDayStart('2026-01-15', 'America/Tijuana').toISOString()).toBe('2026-01-15T08:00:00.000Z');
  });
  it('suma días de calendario y valida zonas IANA', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(isValidTimezone(MX)).toBe(true);
    expect(isValidTimezone('Mexico/Inventada')).toBe(false);
    expect(isValidTimezone('UTC-6')).toBe(false);
  });
});
