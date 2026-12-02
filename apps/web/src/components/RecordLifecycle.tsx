import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../auth/AuthContext';
import { Alert, Dialog } from './ui';
import { Icon } from './ui/Icon';

type Usage = { eliminable: boolean; motivos: string[] };
/** «a», «a y b», «a, b y c». */
const listText = (xs: string[]) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1]);

/**
 * Archivar / reactivar y eliminación definitiva segura de un registro (clientes y proveedores).
 * La API decide: solo elimina sin historial; si lo hay responde 409 con el motivo y aquí se ofrece archivar.
 */
export const RecordLifecycle = ({
  base,
  noun,
  record,
  canArchive,
  canDelete,
  onDone,
  hint,
  blockedAdvice,
}: {
  /** Texto bajo el título (por omisión, el de archivar). */
  hint?: string;
  /** Recomendación cuando la eliminación está bloqueada (por omisión, archivar). */
  blockedAdvice?: string;
  /** Ruta de la API del registro, p. ej. `/customers/<id>`. */
  base: string;
  /** «cliente», «proveedor». */
  noun: string;
  record: { name: string; isActive: boolean };
  canArchive: boolean;
  canDelete: boolean;
  /** Se llama con el mensaje para el aviso cuando la acción terminó. */
  onDone: (message: string) => void | Promise<void>;
}) => {
  const { api } = useAuth();
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState('');
  if (!canArchive && !canDelete) return null;

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setError('');
    try {
      const message = await fn();
      setUsage(null);
      await onDone(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible completar la acción');
    } finally {
      setBusy(false);
    }
  };
  const setActive = (isActive: boolean) =>
    run(async () => {
      await api(base, { method: 'PATCH', body: JSON.stringify({ isActive }) });
      return isActive ? `«${record.name}» reactivado.` : `«${record.name}» archivado: conserva todo su historial.`;
    });
  const askDelete = async () => {
    setBusy(true);
    setError('');
    try {
      setUsage(await api<Usage>(base + '/usage'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible revisar el ' + noun);
    } finally {
      setBusy(false);
    }
  };
  const remove = () =>
    run(async () => {
      await api(base, { method: 'DELETE' });
      return `«${record.name}» eliminado definitivamente.`;
    });
  const close = () => {
    setUsage(null);
    setError('');
  };

  return (
    <section className="stack" aria-label={'Mantenimiento del ' + noun}>
      <h3>Mantenimiento del registro</h3>
      <p className="muted small">
        {hint ??
          (record.isActive
          ? `Archivar oculta al ${noun} de las listas activas y de las operaciones nuevas, sin borrar su historial.`
          : `Este ${noun} está archivado. Reactívalo para volver a usarlo en operaciones nuevas.`)}
      </p>
      {error && !usage && <Alert tone="error">{error}</Alert>}
      <div className="btn-group">
        {canArchive && (
          <button type="button" className="btn btn--sm" disabled={busy} onClick={() => void setActive(!record.isActive)}>
            <Icon name={record.isActive ? 'history' : 'undo'} /> {record.isActive ? 'Archivar' : 'Reactivar'}
          </button>
        )}
        {canDelete && (
          <button type="button" className="btn btn--sm btn--danger" disabled={busy} onClick={() => void askDelete()}>
            <Icon name="trash" /> Eliminar definitivamente
          </button>
        )}
      </div>
      {usage &&
        createPortal(
          <Dialog title={usage.eliminable ? `¿Eliminar «${record.name}»?` : `«${record.name}» no se puede eliminar`} onClose={close}>
            <div className="stack">
              {usage.eliminable ? (
                <p>
                  No tiene historial. Se eliminará <strong>de forma permanente</strong>: esta acción no se puede deshacer.
                </p>
              ) : (
                <>
                  <p>
                    Tiene historial que debe conservarse: <strong>{listText(usage.motivos)}</strong>.
                  </p>
                  <p className="muted">{blockedAdvice ?? 'Archívalo para ocultarlo; sus documentos y reportes no cambian y puedes reactivarlo cuando quieras.'}</p>
                </>
              )}
              {error && <Alert tone="error">{error}</Alert>}
              <div className="form-actions">
                <button type="button" className="btn" onClick={close}>
                  Cancelar
                </button>
                {usage.eliminable ? (
                  <button type="button" className="btn btn--danger-solid" disabled={busy} onClick={() => void remove()}>
                    Eliminar definitivamente
                  </button>
                ) : (
                  canArchive &&
                  record.isActive && (
                    <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void setActive(false)}>
                      Archivar en su lugar
                    </button>
                  )
                )}
              </div>
            </div>
          </Dialog>,
          document.body,
        )}
    </section>
  );
};
