import type { ReactNode } from 'react';
export const LoadingState = ({ label = 'Cargando información…' }: { label?: string }) => (
  <div className="loading-state" role="status">
    <span className="loading-dot" aria-hidden="true" />
    {label}
  </div>
);
export const EmptyState = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="empty-state">
    <span aria-hidden="true">◇</span>
    <h3>{title}</h3>
    <div>{children}</div>
  </div>
);
export const StatusBadge = ({ status }: { status: string }) => (
  <span className={'status-badge status-' + status}>
    {(
      {
        completed: 'Completada',
        cancelled: 'Cancelada',
        ordered: 'Pendiente',
        partial: 'Parcial',
        received: 'Recibida',
      } as Record<string, string>
    )[status] ?? status}
  </span>
);
