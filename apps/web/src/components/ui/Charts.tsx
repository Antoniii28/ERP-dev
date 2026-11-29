import { useMemo, useRef, useState } from 'react';
import { moneyShort } from './index';

export type Point = { key: string; label: string; value: number; detail?: string };

/**
 * Columnas por periodo (una serie). Barras delgadas ancladas a la base, retícula tenue,
 * tooltip por barra con objetivo de interacción mayor a la marca y tabla accesible equivalente.
 */
export const ColumnChart = ({
  points,
  height = 180,
  format = moneyShort,
  title,
  color = 'var(--chart-1)',
}: {
  points: Point[];
  height?: number;
  format?: (n: number) => string;
  title: string;
  color?: string;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...points.map((p) => p.value), 1);
  const ticks = useMemo(() => {
    const step = niceStep(max / 3);
    return [0, step, step * 2, step * 3].filter((t) => t <= Math.max(max, step * 3));
  }, [max]);
  const top = ticks[ticks.length - 1] || 1;
  const width = 1000,
    left = 56,
    bottom = 22,
    inner = width - left,
    plot = height - bottom - 8;
  const slot = inner / Math.max(points.length, 1);
  const bar = Math.max(3, Math.min(28, slot * 0.62));
  const labelEvery = Math.ceil(points.length / 10);
  const p = hover === null ? null : points[hover];
  return (
    <div className="chart" ref={ref}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        style={{ height }}
        role="img"
        aria-label={title}
        onMouseLeave={() => setHover(null)}
      >
        {ticks.map((t) => {
          const y = 8 + plot - (t / top) * plot;
          return (
            <g key={t}>
              <line x1={left} x2={width} y1={y} y2={y} stroke="var(--chart-grid)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}
        {points.map((pt, i) => {
          const h = (pt.value / top) * plot;
          const x = left + i * slot + (slot - bar) / 2;
          return (
            <g key={pt.key}>
              <rect
                x={left + i * slot}
                y={0}
                width={slot}
                height={height - bottom}
                fill={hover === i ? 'rgba(15,29,51,.04)' : 'transparent'}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
              />
              {pt.value > 0 && (
                <path
                  d={roundedTop(x, 8 + plot - h, bar, h, Math.min(4, bar / 2))}
                  fill={color}
                  opacity={hover === null || hover === i ? 1 : 0.55}
                  pointerEvents="none"
                />
              )}
            </g>
          );
        })}
        <line x1={left} x2={width} y1={8 + plot} y2={8 + plot} stroke="var(--border-strong)" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* Etiquetas en HTML para que no se deformen con el escalado del SVG */}
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        {ticks.map((t) => (
          <span
            key={t}
            className="small muted num"
            style={{ position: 'absolute', left: 0, width: (left / width) * 100 - 0.6 + '%', textAlign: 'right', top: 8 + plot - (t / top) * plot - 8 }}
          >
            {format(t)}
          </span>
        ))}
        {points.map((pt, i) =>
          i % labelEvery === 0 ? (
            <span
              key={pt.key}
              className="small muted"
              style={{ position: 'absolute', top: height - bottom + 4, left: ((left + i * slot + slot / 2) / width) * 100 + '%', transform: 'translateX(-50%)', whiteSpace: 'nowrap' }}
            >
              {pt.label}
            </span>
          ) : null,
        )}
      </div>
      {p && (
        <div
          className="chart__tip"
          style={{ left: ((left + hover! * slot + slot / 2) / width) * 100 + '%', top: 8 + plot - (p.value / top) * plot }}
        >
          <strong>{format === moneyShort ? fullMoney(p.value) : format(p.value)}</strong>
          {p.label}
          {p.detail ? ' · ' + p.detail : ''}
        </div>
      )}
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {points.map((pt) => (
            <tr key={pt.key}>
              <th>{pt.label}</th>
              <td>{fullMoney(pt.value)}</td>
              <td>{pt.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const fullMoney = (n: number) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);
const niceStep = (raw: number) => {
  if (raw <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
};
const roundedTop = (x: number, y: number, w: number, h: number, r: number) => {
  const rr = Math.min(r, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
};

/** Barras horizontales con etiqueta y valor en texto (no depende del color). */
export const BarList = ({
  rows,
  format,
  color = 'var(--chart-1)',
}: {
  rows: Array<{ key: string; label: string; value: number; sub?: string; color?: string }>;
  format: (n: number) => string;
  color?: string;
}) => {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="bar-list">
      {rows.map((r) => (
        <div className="bar-list__row" key={r.key}>
          <span className="truncate" title={r.label}>
            {r.label}
            {r.sub && <span className="muted small"> · {r.sub}</span>}
          </span>
          <span className="num strong">{format(r.value)}</span>
          <div className="bar-list__track" aria-hidden="true">
            <div className="bar-list__fill" style={{ width: (r.value / max) * 100 + '%', background: r.color ?? color }} />
          </div>
        </div>
      ))}
    </div>
  );
};
