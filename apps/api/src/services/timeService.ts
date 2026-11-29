/**
 * Utilidades de zona horaria del negocio. Las fechas se ALMACENAN en UTC; los periodos de reportes,
 * filtros y agrupaciones diarias se calculan en la zona IANA de la empresa (por omisión, Ciudad de México).
 * No se usan desplazamientos fijos: el desfase se obtiene con Intl para cada instante (soporta horario de verano).
 */
export const DEFAULT_TIMEZONE = 'America/Mexico_City';

export const isValidTimezone = (tz: unknown): tz is string => {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/** Desfase (ms) de la zona respecto a UTC en un instante dado. */
export const offsetMs = (instant: number, tz: string) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - (instant - (instant % 1000));
};

/** Instante UTC en que inicia el día local `YYYY-MM-DD` en la zona indicada. */
export const zonedDayStart = (day: string, tz: string) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d);
  let start = guess - offsetMs(guess, tz);
  start = guess - offsetMs(start, tz); // segunda pasada por cambios de horario
  return new Date(start);
};

/** Fecha local `YYYY-MM-DD` de un instante en la zona indicada. */
export const localDay = (value: Date | string | number, tz: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));

export const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
