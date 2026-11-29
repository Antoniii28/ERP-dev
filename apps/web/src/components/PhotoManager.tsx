import type { ProductPhoto } from '@erp/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { mediaUrl, useAuth } from '../auth/AuthContext';
import { Alert, Dialog, Icon, errorText, useToast } from './ui';

/** Formatos aceptados; el servidor vuelve a validar la firma binaria del archivo. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PHOTO_ACCEPT = PHOTO_TYPES.join(',');
const MAX_INPUT_BYTES = 15 * 1024 * 1024; // antes de optimizar
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_SIDE = 1600;
const THUMB_SIDE = 400;
export const MAX_PHOTOS = 12;

type Prepared = { full: Blob; thumb: Blob | null; preview: string };

const loadBitmap = (file: Blob) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('El archivo no es una imagen válida o está dañado.'));
    };
    img.src = url;
  });
const encode = (img: HTMLImageElement, side: number, quality: number) =>
  new Promise<Blob | null>((resolve) => {
    const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return resolve(null);
    ctx.fillStyle = '#ffffff'; // fondo blanco para PNG con transparencia al pasar a JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((b) => resolve(b), 'image/jpeg', quality);
  });

/** Valida y optimiza en el navegador: reduce a 1600 px y genera miniatura de 400 px. */
export const preparePhoto = async (file: File): Promise<Prepared> => {
  if (!PHOTO_TYPES.includes(file.type)) throw new Error(`«${file.name}» no es JPG, PNG ni WebP.`);
  if (file.size > MAX_INPUT_BYTES) throw new Error(`«${file.name}» supera 15 MB.`);
  const img = await loadBitmap(file).catch(() => {
    throw new Error(`«${file.name}» no es una imagen válida o está dañada.`);
  });
  if (img.naturalWidth < 64 || img.naturalHeight < 64) throw new Error(`«${file.name}» es demasiado pequeña (mínimo 64 px).`);
  const needsResize = Math.max(img.naturalWidth, img.naturalHeight) > MAX_SIDE || file.size > 1.5 * 1024 * 1024;
  const full = needsResize ? ((await encode(img, MAX_SIDE, 0.86)) ?? file) : file;
  if (full.size > MAX_UPLOAD_BYTES) throw new Error(`«${file.name}» sigue superando 5 MB después de optimizarla.`);
  const thumb = await encode(img, THUMB_SIDE, 0.8);
  return { full, thumb, preview: img.src };
};

/** Sube una fotografía preparada (y su miniatura) a un modelo existente. */
export const uploadPhoto = async (
  api: ReturnType<typeof useAuth>['api'],
  modelId: string,
  prepared: Prepared,
  options: { color?: string | null; primary?: boolean } = {},
) => {
  const qs = new URLSearchParams();
  if (options.color) qs.set('color', options.color);
  if (options.primary) qs.set('primary', '1');
  const photo = await api<ProductPhoto>(`/catalog/models/${modelId}/images${qs.size ? '?' + qs : ''}`, {
    method: 'POST',
    headers: { 'Content-Type': prepared.full.type || 'application/octet-stream' },
    body: prepared.full,
  });
  if (prepared.thumb)
    return api<ProductPhoto>(`/catalog/images/${photo._id}/thumbnail`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg' },
      body: prepared.thumb,
    }).catch(() => photo); // sin miniatura se usa la imagen completa
  return photo;
};

/** Zona para elegir archivos con el explorador del sistema o arrastrarlos. No accede a carpetas por sí sola. */
export const PhotoDropzone = ({ onFiles, disabled, compact }: { onFiles: (files: File[]) => void; disabled?: boolean; compact?: boolean }) => {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      className={'dropzone' + (over ? ' is-over' : '') + (compact ? ' dropzone--compact' : '') + (disabled ? ' is-disabled' : '')}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!disabled) onFiles([...e.dataTransfer.files]);
      }}
    >
      <Icon name="upload" />
      <div>
        <strong>Arrastra fotografías aquí</strong>
        <span className="muted small"> o </span>
        <button type="button" className="btn btn--sm" disabled={disabled} onClick={() => input.current?.click()}>
          Elegir archivos…
        </button>
        <div className="muted small">JPG, PNG o WebP · hasta 12 por modelo · se optimizan automáticamente</div>
      </div>
      <input
        ref={input}
        type="file"
        accept={PHOTO_ACCEPT}
        multiple
        hidden
        aria-label="Elegir fotografías del calzado"
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
    </div>
  );
};

/** Fotografía con estado neutro si no existe o no carga (nunca muestra una imagen rota). */
export const Photo = ({ src, alt = '', className = 'thumb', lazy = true }: { src?: string | null; alt?: string; className?: string; lazy?: boolean }) => {
  const [failed, setFailed] = useState(false);
  const url = mediaUrl(src);
  useEffect(() => setFailed(false), [url]);
  return (
    <span className={className}>
      {url && !failed ? <img src={url} alt={alt} loading={lazy ? 'lazy' : 'eager'} decoding="async" onError={() => setFailed(true)} /> : <Icon name="shoe" />}
    </span>
  );
};

/** Gestión de fotografías de un modelo guardado. */
export const PhotoManager = ({ modelId, colors, canEdit, onChange }: { modelId: string; colors: string[]; canEdit: boolean; onChange?: (photos: ProductPhoto[]) => void }) => {
  const { api } = useAuth();
  const toast = useToast();
  const [photos, setPhotos] = useState<ProductPhoto[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<ProductPhoto | null>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replacing = useRef<ProductPhoto | null>(null);
  const update = useCallback(
    (next: ProductPhoto[]) => {
      setPhotos(next);
      onChange?.(next);
    },
    [onChange],
  );
  const load = useCallback(async () => {
    try {
      update(await api<ProductPhoto[]>(`/catalog/models/${modelId}/images`));
    } catch (e) {
      setError(errorText(e, 'No fue posible cargar las fotografías.'));
    }
  }, [api, modelId, update]);
  useEffect(() => {
    void load();
  }, [load]);
  const add = async (files: File[]) => {
    setError('');
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) return setError(`El modelo ya tiene ${MAX_PHOTOS} fotografías. Elimina alguna para agregar otra.`);
    const errors: string[] = [];
    let added = 0;
    for (const [i, file] of files.slice(0, room).entries()) {
      setBusy(`Subiendo ${i + 1} de ${Math.min(files.length, room)}…`);
      try {
        await uploadPhoto(api, modelId, await preparePhoto(file));
        added++;
      } catch (e) {
        errors.push(errorText(e, `No se pudo subir «${file.name}».`));
      }
    }
    if (files.length > room) errors.push(`Se omitieron ${files.length - room} archivo(s): máximo ${MAX_PHOTOS} por modelo.`);
    setBusy('');
    if (errors.length) setError(errors.join(' '));
    if (added) toast(added === 1 ? 'Fotografía agregada' : `${added} fotografías agregadas`);
    await load();
  };
  const patch = async (photo: ProductPhoto, body: Record<string, unknown>, done: string) => {
    setBusy('Guardando…');
    try {
      await api(`/catalog/images/${photo._id}`, { method: 'PATCH', body: JSON.stringify(body) });
      toast(done);
      await load();
    } catch (e) {
      setError(errorText(e, 'No fue posible actualizar la fotografía.'));
    } finally {
      setBusy('');
    }
  };
  const replace = async (file: File | undefined) => {
    const target = replacing.current;
    if (!file || !target) return;
    setError('');
    setBusy('Reemplazando…');
    try {
      const prepared = await preparePhoto(file);
      const photo = await api<ProductPhoto>(`/catalog/images/${target._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': prepared.full.type || 'application/octet-stream' },
        body: prepared.full,
      });
      if (prepared.thumb)
        await api(`/catalog/images/${photo._id}/thumbnail`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: prepared.thumb }).catch(() => null);
      toast('Fotografía reemplazada');
      await load();
    } catch (e) {
      setError(errorText(e, 'No fue posible reemplazar la fotografía.'));
    } finally {
      setBusy('');
    }
  };
  const remove = async (photo: ProductPhoto) => {
    setConfirm(null);
    setBusy('Eliminando…');
    try {
      await api(`/catalog/images/${photo._id}`, { method: 'DELETE' });
      toast('Fotografía eliminada');
      await load();
    } catch (e) {
      setError(errorText(e, 'No fue posible eliminar la fotografía.'));
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="stack-sm" aria-label="Fotografías del modelo" role="group">
      {photos.length ? (
        <ul className="photo-grid">
          {photos.map((p, i) => (
            <li key={p._id} className={'photo-card' + (p.isPrimary ? ' is-primary' : '')}>
              <a href={mediaUrl(p.url) ?? undefined} target="_blank" rel="noreferrer" className="photo-card__img" aria-label={`Ver fotografía ${i + 1} en tamaño completo`}>
                <Photo src={p.thumbUrl} className="photo-card__frame" alt={`Fotografía ${i + 1}${p.color ? ' · ' + p.color : ''}`} />
              </a>
              {p.isPrimary && <span className="photo-card__badge">Principal</span>}
              {canEdit ? (
                <div className="photo-card__tools">
                  <select
                    aria-label={`Color de la fotografía ${i + 1}`}
                    value={p.color ?? ''}
                    onChange={(e) => void patch(p, { color: e.target.value || null }, 'Color asignado')}
                    disabled={!!busy}
                  >
                    <option value="">Todos los colores</option>
                    {[...new Set([...colors, ...(p.color ? [p.color] : [])])].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <div className="btn-group">
                    {!p.isPrimary && (
                      <button type="button" className="btn btn--ghost btn--icon btn--sm" title="Usar como principal" aria-label={`Usar fotografía ${i + 1} como principal`} disabled={!!busy} onClick={() => void patch(p, { isPrimary: true }, 'Fotografía principal actualizada')}>
                        <Icon name="star" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--ghost btn--icon btn--sm"
                      title="Reemplazar"
                      aria-label={`Reemplazar fotografía ${i + 1}`}
                      disabled={!!busy}
                      onClick={() => {
                        replacing.current = p;
                        replaceInput.current?.click();
                      }}
                    >
                      <Icon name="refresh" />
                    </button>
                    <button type="button" className="btn btn--ghost btn--icon btn--sm btn--danger" title="Eliminar" aria-label={`Eliminar fotografía ${i + 1}`} disabled={!!busy} onClick={() => setConfirm(p)}>
                      <Icon name="trash" />
                    </button>
                  </div>
                </div>
              ) : (
                p.color && <span className="photo-card__color small muted">{p.color}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">{canEdit ? 'Este modelo aún no tiene fotografías.' : 'Sin fotografías.'}</p>
      )}
      {canEdit && photos.length < MAX_PHOTOS && <PhotoDropzone onFiles={(f) => void add(f)} disabled={!!busy} compact={photos.length > 0} />}
      <input ref={replaceInput} type="file" accept={PHOTO_ACCEPT} hidden aria-label="Elegir fotografía de reemplazo" onChange={(e) => { void replace(e.target.files?.[0]); e.target.value = ''; }} />
      {busy && <p className="muted small" role="status">{busy}</p>}
      {error && <Alert tone="error">{error}</Alert>}
      {confirm && (
        <Dialog title="¿Eliminar fotografía?" onClose={() => setConfirm(null)}>
          <div className="stack">
            <p>Se eliminará solo esta fotografía. El modelo, sus tallas, colores y existencias no cambian.</p>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setConfirm(null)}>
                Cancelar
              </button>
              <button type="button" className="btn btn--danger-solid" onClick={() => void remove(confirm)}>
                Eliminar fotografía
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
};
