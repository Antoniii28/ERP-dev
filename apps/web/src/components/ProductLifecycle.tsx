import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../auth/AuthContext';
import { Alert, Dialog, useToast } from './ui';
import { Icon } from './ui/Icon';

type Usage = {
  variantes: number;
  fotografias: number;
  eliminable: boolean;
  motivos: string[];
};

/**
 * Archivar / reactivar (products.update) y eliminar de forma segura (products.delete).
 * La API solo elimina productos sin historial ni existencias; con historial ofrece archivar.
 */
export const ProductLifecycle = ({
  kind,
  product,
  canArchive,
  canDelete,
  onArchived,
  onDeleted,
}: {
  kind: 'style' | 'legacy';
  product: { _id: string; name: string; isActive: boolean };
  canArchive: boolean;
  canDelete: boolean;
  onArchived: (isActive: boolean) => void | Promise<void>;
  onDeleted: () => void | Promise<void>;
}) => {
  const { api } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState('');
  const base = kind === 'style' ? `/catalog/models/${product._id}` : `/products/${product._id}`;
  const noun = kind === 'style' ? 'modelo' : 'producto';

  const setActive = async (isActive: boolean) => {
    setBusy(true);
    try {
      await api(base, { method: 'PATCH', body: JSON.stringify({ isActive }) });
      toast(isActive ? `«${product.name}» reactivado.` : `«${product.name}» archivado: ya no aparece para vender.`);
      setUsage(null);
      await onArchived(isActive);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible actualizar');
    } finally {
      setBusy(false);
    }
  };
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
  const remove = async () => {
    setBusy(true);
    try {
      await api(base, { method: 'DELETE' });
      toast(`«${product.name}» eliminado.`);
      setUsage(null);
      await onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible eliminar');
    } finally {
      setBusy(false);
    }
  };

  if (!canArchive && !canDelete) return null;
  const close = () => {
    setUsage(null);
    setError('');
  };
  return (
    <>
      {canArchive && (
        <button className="btn btn--sm" disabled={busy} onClick={() => void setActive(!product.isActive)}>
          <Icon name={product.isActive ? 'history' : 'undo'} /> {product.isActive ? 'Archivar' : 'Reactivar'}
        </button>
      )}
      {canDelete && (
        <button className="btn btn--sm btn--danger" disabled={busy} onClick={() => void askDelete()}>
          <Icon name="trash" /> Eliminar
        </button>
      )}
      {/* Portal: el diálogo no hereda estilos de la lista donde está el botón (p. ej. el registro anterior). */}
      {error && !usage && createPortal(
        <Dialog title="No se completó la acción" onClose={close}>
          <Alert tone="error">{error}</Alert>
        </Dialog>,
        document.body,
      )}
      {usage && createPortal(
        <Dialog title={usage.eliminable ? `¿Eliminar «${product.name}»?` : `«${product.name}» no se puede eliminar`} onClose={close}>
          <div className="stack">
            {usage.eliminable ? (
              <>
                <p>
                  Se eliminará definitivamente, junto con {usage.variantes} {usage.variantes === 1 ? 'variante' : 'variantes'} y {usage.fotografias}{' '}
                  {usage.fotografias === 1 ? 'fotografía' : 'fotografías'}. No tiene ventas, compras, movimientos ni existencias. Esta acción no se puede deshacer.
                </p>
              </>
            ) : (
              <>
                <p>
                  Tiene historial que debe conservarse: <strong>{usage.motivos.join(', ')}</strong>.
                </p>
                <p className="muted">Archívalo para ocultarlo del punto de venta y de los listados activos; sus ventas, compras y reportes no cambian, y puedes reactivarlo cuando quieras.</p>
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
                product.isActive && (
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
    </>
  );
};
