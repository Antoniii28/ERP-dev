import type { FootwearModel, FootwearVariant, PagedResult } from '@erp/types';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { fetchAllBalances } from './PosPage';
import { Photo, PhotoDropzone, PhotoManager, MAX_PHOTOS, preparePhoto, uploadPhoto } from '../components/PhotoManager';
import { useWorkspace } from '../auth/WorkspaceContext';
import { ProductLifecycle } from '../components/ProductLifecycle';
import {
  Alert,
  Badge,
  ColorDot,
  Drawer,
  Empty,
  Icon,
  NoAccess,
  PageHead,
  Pager,
  SearchInput,
  SkeletonRows,
  errorText,
  money,
  number,
  pairs as pairsText,
  useDebounced,
  useToast,
} from '../components/ui';

type Style = FootwearModel;
type Variant = FootwearVariant;
type Page<T> = PagedResult<T>;
type Availability = {
  branches: Array<{ _id: string; name: string }>;
  variants: Array<{ variantId: string; size: string; color: string; minStock: number; isActive: boolean; byBranch: Record<string, number> }>;
};
const blankStyle = { sku: '', name: '', brand: '', model: '', category: '', description: '', photos: '', isActive: true };
const blankVariant = { sku: '', barcode: '', sizeSystem: 'MX', size: '', color: '', cost: 0, price: 0, minStock: 0, imageUrl: '', isActive: true };
const sizeSort = (a: string, b: string) => {
  const x = parseFloat(a),
    y = parseFloat(b);
  return Number.isFinite(x) && Number.isFinite(y) && x !== y ? x - y : a.localeCompare(b);
};

export const CatalogPage = () => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const read = ws.can('products.read'),
    create = ws.can('products.create'),
    update = ws.can('products.update');
  const [models, setModels] = useState<Page<Style>>({ items: [], total: 0, page: 1, limit: 25 });
  const [allModels, setAllModels] = useState<Style[]>([]);
  const [q, setQ] = useState('');
  const query = useDebounced(q, 250);
  const [active, setActive] = useState('true');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Style | null>(null);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [styleDrawer, setStyleDrawer] = useState<null | 'new' | Style>(params.get('nuevo') ? 'new' : null);
  const [variantDrawer, setVariantDrawer] = useState<null | 'new' | Variant>(null);
  const [curveDrawer, setCurveDrawer] = useState(false);
  // null mientras se consultan las existencias: así no se muestra «0» como si fuera un dato.
  const [pairs, setPairs] = useState<Map<string, { units: number; low: number }> | null>(null);
  const generation = useRef(0);

  const load = useCallback(async () => {
    if (!read || !ws.companyId) return;
    const id = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const common = new URLSearchParams({ companyId: ws.companyId, q: query, active, brand, category, page: String(page), limit: '25' });
      const [data, facets] = await Promise.all([
        api<Page<Style>>('/catalog/models?' + common),
        api<Page<Style>>('/catalog/models?' + new URLSearchParams({ companyId: ws.companyId, active: 'all', limit: '100' })),
      ]);
      if (id !== generation.current) return;
      setModels(data);
      setAllModels(facets.items);
    } catch (e) {
      if (id === generation.current) setError(errorText(e, 'No fue posible cargar el catálogo.'));
    } finally {
      if (id === generation.current) setLoading(false);
    }
  }, [api, read, ws.companyId, query, active, brand, category, page]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => setPage(1), [query, active, brand, category]);

  const loadDetail = useCallback(async () => {
    if (!selected || !ws.companyId) return;
    setDetailLoading(true);
    try {
      const [v, a] = await Promise.all([
        api<Page<Variant>>('/catalog/variants?' + new URLSearchParams({ companyId: ws.companyId, productId: selected._id, active: 'all', limit: '100' })),
        api<Availability>('/stock/availability?' + new URLSearchParams({ companyId: ws.companyId, productId: selected._id })).catch(() => null),
      ]);
      setVariants(v.items);
      setAvailability(a);
    } catch (e) {
      setError(errorText(e, 'No fue posible cargar las variantes.'));
    } finally {
      setDetailLoading(false);
    }
  }, [api, selected, ws.companyId]);
  useEffect(() => {
    setVariants([]);
    setAvailability(null);
    void loadDetail();
  }, [loadDetail]);

  // Pares y alertas por modelo (consulta de existencias; si el rol no la tiene, se omite).
  useEffect(() => {
    if (!ws.companyId || !ws.branches.length) return;
    let active = true;
    const branches = ws.branchId ? [ws.branchId] : ws.branches.slice(0, 6).map((b) => b._id);
    Promise.all(
      branches.map((b) =>
        fetchAllBalances<{ productId: string; variantId?: string; quantity: number; minStock: number; isActive: boolean }>(api, {
          companyId: ws.companyId,
          branchId: b,
        }),
      ),
    )
      .then((pages) => {
        if (!active) return;
        const map = new Map<string, { units: number; low: number }>();
        for (const row of pages.flatMap((p) => p.items)) {
          if (!row.variantId || !row.isActive) continue;
          const s = map.get(row.productId) ?? { units: 0, low: 0 };
          s.units += Math.max(0, row.quantity);
          if (row.quantity <= row.minStock) s.low++;
          map.set(row.productId, s);
        }
        setPairs(map);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api, ws.companyId, ws.branchId, ws.branches, variants]);
  useEffect(() => {
    if (!selected && models.items.length && window.matchMedia('(min-width: 1101px)').matches) setSelected(models.items[0]!);
  }, [models.items, selected]);

  const brands = useMemo(() => [...new Set(allModels.map((m) => m.brand).filter(Boolean))].sort(), [allModels]);
  const categories = useMemo(() => [...new Set(allModels.map((m) => m.category).filter(Boolean))].sort(), [allModels]);

  if (!read && !create && !update) return <NoAccess title="Calzado" />;

  return (
    <div className="page">
      <PageHead
        title="Calzado"
        description="Modelos, tallas, colores y precios. Selecciona un modelo para ver su disponibilidad por talla."
        actions={
          create && (
            <button className="btn btn--primary" onClick={() => setStyleDrawer('new')}>
              <Icon name="plus" /> Nuevo modelo
            </button>
          )
        }
      />
      {error && <Alert tone="error" action={<button className="btn btn--sm" onClick={() => void load()}>Reintentar</button>}>{error}</Alert>}
      <div className={'split ' + (selected ? 'split--catalog' : 'split--wide-aside')}>
        <div className="card">
          <div className="card__head" style={{ flexWrap: 'wrap' }}>
            <div className="toolbar" style={{ flex: 1 }}>
              <SearchInput value={q} onChange={setQ} label="Buscar modelo, marca, SKU o código" placeholder="Buscar modelo, marca, SKU o código…" />
              <select aria-label="Marca" value={brand} onChange={(e) => setBrand(e.target.value)} style={{ width: 'auto', minWidth: 120 }}>
                <option value="">Marca</option>
                {brands.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
              <select aria-label="Categoría" value={category} onChange={(e) => setCategory(e.target.value)} style={{ width: 'auto', minWidth: 120 }}>
                <option value="">Categoría</option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <select aria-label="Estado" value={active} onChange={(e) => setActive(e.target.value)} style={{ width: 'auto', minWidth: 100 }}>
                <option value="true">Activos</option>
                <option value="false">Inactivos</option>
                <option value="all">Todos</option>
              </select>
            </div>
          </div>
          {loading && !models.items.length ? (
            <SkeletonRows rows={8} />
          ) : models.items.length ? (
            <div className="table-wrap" role="region" aria-label="Modelos de calzado" tabIndex={0}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Modelo</th>
                    <th className="hide-phone">Categoría</th>
                    <th className="num">Pares</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {models.items.map((m) => (
                    <tr
                      key={m._id}
                      className={'is-clickable' + (selected?._id === m._id ? ' is-selected' : '')}
                      onClick={() => setSelected(m)}
                      onKeyDown={(e) => e.key === 'Enter' && setSelected(m)}
                      tabIndex={0}
                      aria-selected={selected?._id === m._id}
                    >
                      <td>
                        <div className="row">
                          <Photo src={m.coverUrl ?? m.imageUrls[0]} />
                          <span style={{ minWidth: 0 }}>
                            <span className="table__primary">{m.name}</span>
                            <span className="table__sub truncate">{[m.brand, m.model].filter(Boolean).join(' · ')}</span>
                          </span>
                        </div>
                      </td>
                      <td className="hide-phone">{m.category}</td>
                      <td className="num">
                        {pairs ? <span className="strong">{number(pairs.get(m._id)?.units ?? 0)}</span> : <span className="muted" aria-label="Cargando pares">…</span>}
                        {(pairs?.get(m._id)?.low ?? 0) > 0 && <span className="table__sub" style={{ color: 'var(--warning)' }}>{pairs!.get(m._id)!.low} por reponer</span>}
                      </td>
                      <td>{m.isActive ? <Badge tone="success">Activo</Badge> : <Badge>Inactivo</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              icon="shoe"
              title={q || brand || category ? 'Ningún modelo coincide con los filtros' : 'Aún no hay modelos de calzado'}
              action={create && !q && <button className="btn btn--primary" onClick={() => setStyleDrawer('new')}><Icon name="plus" /> Crear el primer modelo</button>}
            />
          )}
          {models.total > models.limit && (
            <div className="card__foot">
              <Pager page={page} pageSize={models.limit} total={models.total} onPage={setPage} noun="modelos" disabled={loading} />
            </div>
          )}
        </div>

        {selected ? (
          <ModelDetail
            model={selected}
            variants={variants}
            availability={availability}
            loading={detailLoading}
            branchId={ws.branchId}
            canEdit={update}
            canCreate={create}
            onClose={() => setSelected(null)}
            actions={
              <ProductLifecycle
                key={selected._id}
                kind="style"
                product={selected}
                canArchive={update}
                canDelete={ws.can('products.delete')}
                onArchived={async (isActive) => {
                  setSelected({ ...selected, isActive });
                  await load();
                }}
                onDeleted={async () => {
                  setSelected(null);
                  await load();
                }}
              />
            }
            onEditModel={() => setStyleDrawer(selected)}
            onAddVariant={() => setVariantDrawer('new')}
            onAddCurve={() => setCurveDrawer(true)}
            onEditVariant={(v) => setVariantDrawer(v)}
            onPhotos={(photos) => {
              const cover = photos[0]?.thumbUrl ?? null;
              const patch = (x: Style) => (x._id === selected._id ? { ...x, images: photos, coverUrl: cover } : x);
              setModels((m) => ({ ...m, items: m.items.map(patch) }));
              setSelected((x) => (x && x._id === selected._id && x.coverUrl !== cover ? patch(x) : x));
            }}
          />
        ) : (
          <div className="card hide-phone">
            <Empty icon="grid" title="Selecciona un modelo">
              Verás sus tallas y colores, existencias por sucursal y precios.
            </Empty>
          </div>
        )}
      </div>

      {styleDrawer && (
        <StyleForm
          model={styleDrawer === 'new' ? null : styleDrawer}
          brands={brands}
          categories={categories}
          onClose={() => {
            setStyleDrawer(null);
            if (params.get('nuevo')) setParams({}, { replace: true });
          }}
          onSaved={async (m, isNew) => {
            setStyleDrawer(null);
            if (params.get('nuevo')) setParams({}, { replace: true });
            toast('Modelo guardado.');
            setQ('');
            setSelected(m);
            await load();
            if (isNew && create) setCurveDrawer(true);
          }}
        />
      )}
      {variantDrawer && selected && (
        <VariantForm
          model={selected}
          variant={variantDrawer === 'new' ? null : variantDrawer}
          onClose={() => setVariantDrawer(null)}
          onSaved={async () => {
            setVariantDrawer(null);
            toast('Variante guardada.');
            await loadDetail();
          }}
        />
      )}
      {curveDrawer && selected && (
        <SizeCurveForm
          model={selected}
          existing={variants}
          onClose={() => setCurveDrawer(false)}
          onSingle={() => {
            setCurveDrawer(false);
            setVariantDrawer('new');
          }}
          onSaved={async (n) => {
            setCurveDrawer(false);
            toast(n + (n === 1 ? ' variante creada.' : ' variantes creadas.'));
            await loadDetail();
          }}
        />
      )}
    </div>
  );
};

const ModelDetail = ({
  model,
  variants,
  availability,
  loading,
  branchId,
  canEdit,
  canCreate,
  onClose,
  actions,
  onEditModel,
  onAddVariant,
  onAddCurve,
  onEditVariant,
  onPhotos,
}: {
  model: Style;
  variants: Variant[];
  availability: Availability | null;
  loading: boolean;
  branchId: string;
  canEdit: boolean;
  canCreate: boolean;
  onClose: () => void;
  actions?: ReactNode;
  onEditModel: () => void;
  onAddVariant: () => void;
  onAddCurve: () => void;
  onEditVariant: (v: Variant) => void;
  onPhotos: (photos: NonNullable<Style['images']>) => void;
}) => {
  const [scope, setScope] = useState(branchId);
  useEffect(() => setScope(branchId), [branchId]);
  const qty = (variantId: string) => {
    const v = availability?.variants.find((x) => x.variantId === variantId);
    if (!v) return 0;
    return scope ? v.byBranch[scope] ?? 0 : Object.values(v.byBranch).reduce((a, b) => a + b, 0);
  };
  const activeVariants = variants.filter((v) => v.isActive);
  const sizes = [...new Set(activeVariants.map((v) => v.size))].sort(sizeSort);
  const colors = [...new Set(activeVariants.map((v) => v.color))].sort();
  const totalPairs = activeVariants.reduce((s, v) => s + qty(v._id), 0);
  const prices = activeVariants.map((v) => v.price);
  return (
    <section className="card sticky-aside" aria-label={'Detalle de ' + model.name}>
      <div className="card__head">
        <div className="row" style={{ minWidth: 0 }}>
          <Photo src={model.coverUrl ?? model.imageUrls[0]} className="thumb thumb--lg" lazy={false} />
          <div style={{ minWidth: 0 }}>
            <h2 className="truncate">{model.name}</h2>
            <div className="muted small">
              {[model.brand, model.model, model.category].filter(Boolean).join(' · ')} · <span className="mono">{model.sku}</span>
            </div>
            <div className="row small" style={{ marginTop: 4, gap: 10 }}>
              {!model.isActive && <Badge>Inactivo</Badge>}
              <span>
                <strong>{number(totalPairs)}</strong> pares
              </span>
              <span>
                <strong>{activeVariants.length}</strong> variantes
              </span>
              {prices.length > 0 && (
                <span>
                  <strong>{money(Math.min(...prices))}</strong>
                  {Math.max(...prices) !== Math.min(...prices) && ' – ' + money(Math.max(...prices))}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="btn-group" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {actions}
          {canEdit && (
            <button className="btn btn--sm" onClick={onEditModel}>
              <Icon name="edit" /> Editar
            </button>
          )}
          <button className="btn btn--ghost btn--icon btn--sm" onClick={onClose} aria-label="Cerrar detalle">
            <Icon name="x" />
          </button>
        </div>
      </div>
      <div className="card__body stack">
        <div className="row row--between row--wrap">
          <h3>Existencias por talla y color</h3>
          {availability && availability.branches.length > 1 && (
            <select aria-label="Sucursal del detalle" value={scope} onChange={(e) => setScope(e.target.value)} style={{ width: 'auto', height: 30, fontSize: 12 }}>
              <option value="">Todas las sucursales</option>
              {availability.branches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </div>
        {loading && !variants.length ? (
          <SkeletonRows rows={3} />
        ) : sizes.length && colors.length ? (
          <>
            <div className="table-wrap">
              <table className="matrix" aria-label="Matriz de existencias por talla y color">
                <thead>
                  <tr>
                    <th scope="col">Color \ Talla</th>
                    {sizes.map((s) => (
                      <th scope="col" key={s}>
                        {s}
                      </th>
                    ))}
                    <th scope="col">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {colors.map((c) => {
                    let rowTotal = 0;
                    return (
                      <tr key={c}>
                        <th scope="row">
                          <span className="row" style={{ gap: 6 }}>
                            <ColorDot color={c} /> {c}
                          </span>
                        </th>
                        {sizes.map((s) => {
                          const v = activeVariants.find((x) => x.size === s && x.color === c);
                          if (!v) return <td key={s} className="cell-na" title="No existe esta combinación">—</td>;
                          const n = qty(v._id);
                          rowTotal += n;
                          const min = scope ? v.minStock : v.minStock * (availability?.branches.length ?? 1);
                          return (
                            <td
                              key={s}
                              className={n <= 0 ? 'cell-out' : n <= min ? 'cell-low' : 'cell-ok'}
                              title={v.sku + ' · ' + pairsText(n) + ' · mínimo ' + v.minStock + (scope ? '' : ' por sucursal')}
                            >
                              {n}
                            </td>
                          );
                        })}
                        <td className="strong">{rowTotal}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="legend">
              <span><i style={{ background: 'var(--success-bg)', border: '1px solid var(--success)' }} /> Disponible</span>
              <span><i style={{ background: 'var(--warning-bg)', border: '1px solid var(--warning)' }} /> En o bajo mínimo</span>
              <span><i style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)' }} /> Agotado</span>
              <span>— combinación no registrada</span>
            </div>
          </>
        ) : (
          <Empty compact icon="grid" title="Este modelo aún no tiene tallas">
            Agrega la curva de tallas y colores para empezar a venderlo.
          </Empty>
        )}
        <div className="stack-sm">
          <h3>Fotografías</h3>
          <PhotoManager key={model._id} modelId={model._id} colors={colors} canEdit={canEdit} onChange={onPhotos} />
        </div>
        <div className="row row--between row--wrap">
          <h3>Variantes (SKU)</h3>
          {canCreate && (
            <div className="btn-group">
              <button className="btn btn--sm" onClick={onAddCurve}>
                <Icon name="grid" /> Agregar curva de tallas
              </button>
              <button className="btn btn--sm" onClick={onAddVariant}>
                <Icon name="plus" /> Agregar variante
              </button>
            </div>
          )}
        </div>
        {variants.length > 0 && (
          <div className="card">
            <div className="table-wrap" style={{ maxHeight: 360 }}>
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Talla</th>
                    <th>Color</th>
                    <th className="num">Precio</th>
                    <th className="num">Mín.</th>
                    <th className="num">Exist.</th>
                    <th>Estado</th>
                    {canEdit && <th className="actions"><span className="sr-only">Acciones</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {[...variants]
                    .sort((a, b) => a.color.localeCompare(b.color) || sizeSort(a.size, b.size))
                    .map((v) => (
                      <tr key={v._id}>
                        <td className="mono">{v.sku}</td>
                        <td>
                          {v.sizeSystem} {v.size}
                        </td>
                        <td>
                          <span className="row" style={{ gap: 6 }}>
                            <ColorDot color={v.color} />
                            {v.color}
                          </span>
                        </td>
                        <td className="num">{money(v.price)}</td>
                        <td className="num">{v.minStock}</td>
                        <td className="num">{qty(v._id)}</td>
                        <td>{v.isActive ? <Badge tone="success">Activa</Badge> : <Badge>Inactiva</Badge>}</td>
                        {canEdit && (
                          <td className="actions">
                            <button className="btn btn--ghost btn--sm" onClick={() => onEditVariant(v)} aria-label="Editar variante">
                              <Icon name="edit" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

const StyleForm = ({
  model,
  brands,
  categories,
  onClose,
  onSaved,
}: {
  model: Style | null;
  brands: string[];
  categories: string[];
  onClose: () => void;
  onSaved: (m: Style, isNew: boolean) => Promise<void>;
}) => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const [form, setForm] = useState(
    model
      ? { sku: model.sku, name: model.name, brand: model.brand, model: model.model, category: model.category, description: model.description ?? '', photos: model.imageUrls.join('\n'), isActive: model.isActive }
      : blankStyle,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Fotografías elegidas antes de guardar un modelo nuevo; se suben al crear el modelo.
  const [pending, setPending] = useState<Array<{ name: string; prepared: Awaited<ReturnType<typeof preparePhoto>> }>>([]);
  const [photoError, setPhotoError] = useState('');
  const addPending = async (files: File[]) => {
    setPhotoError('');
    const errors: string[] = [];
    const next = [...pending];
    for (const file of files) {
      if (next.length >= MAX_PHOTOS) {
        errors.push(`Máximo ${MAX_PHOTOS} fotografías por modelo.`);
        break;
      }
      try {
        next.push({ name: file.name, prepared: await preparePhoto(file) });
      } catch (e) {
        errors.push(errorText(e, `No se pudo leer «${file.name}».`));
      }
    }
    setPending(next);
    if (errors.length) setPhotoError(errors.join(' '));
  };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const { photos, isActive, ...fields } = form;
      const data = {
        ...fields,
        imageUrls: photos.split(/\r?\n/).map((v) => v.trim()).filter(Boolean),
        ...(model ? { isActive } : { companyId: ws.companyId }),
      };
      const saved = await api<Style>('/catalog/models' + (model ? '/' + model._id : ''), {
        method: model ? 'PATCH' : 'POST',
        body: JSON.stringify(data),
      });
      if (!model && pending.length) {
        const failed: string[] = [];
        for (const [i, p] of pending.entries())
          await uploadPhoto(api, saved._id, p.prepared, { primary: i === 0 }).catch(() => failed.push(p.name));
        if (failed.length) window.alert('El modelo se guardó, pero no se pudieron subir: ' + failed.join(', ') + '. Puedes agregarlas desde el detalle.');
      }
      await onSaved(saved, !model);
    } catch (err) {
      setError(errorText(err, 'No fue posible guardar el modelo.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Drawer
      title={model ? 'Editar modelo' : 'Nuevo modelo de calzado'}
      subtitle={model ? model.sku : 'Después podrás agregar su curva de tallas y colores.'}
      onClose={onClose}
    >
      <form className="stack" aria-label="Modelo de calzado" onSubmit={(e) => void submit(e)}>
        <div className="form-section">
          <span className="form-section__title">Identificación</span>
          <label className="field">
            <span>Nombre comercial<span className="field__req" aria-hidden="true" /></span>
            <input required minLength={2} maxLength={160} value={form.name} onChange={set('name')} placeholder="Ej. Tenis urbano Nube" />
          </label>
          <div className="form-grid form-grid--2">
            <label className="field">
              <span>Marca<span className="field__req" aria-hidden="true" /></span>
              <input required maxLength={80} list="catalog-brands" value={form.brand} onChange={set('brand')} />
            </label>
            <label className="field">
              <span>Modelo<span className="field__req" aria-hidden="true" /></span>
              <input required maxLength={100} value={form.model} onChange={set('model')} placeholder="Ej. Urbano 01" />
            </label>
            <label className="field">
              <span>Categoría<span className="field__req" aria-hidden="true" /></span>
              <input required maxLength={80} list="catalog-categories" value={form.category} onChange={set('category')} placeholder="Ej. Deportivo" />
            </label>
            <div className="field">
              <label htmlFor="style-sku">
                <span>Código de modelo<span className="field__req" aria-hidden="true" /></span>
              </label>
              <input id="style-sku" aria-describedby="style-sku-hint" required maxLength={50} value={form.sku} onChange={set('sku')} placeholder="Ej. NUBE-URB-01" />
              <span className="field__hint" id="style-sku-hint">Base para los SKU de cada talla y color.</span>
            </div>
          </div>
          <datalist id="catalog-brands">{brands.map((b) => <option key={b} value={b} />)}</datalist>
          <datalist id="catalog-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
        <div className="form-section">
          <span className="form-section__title">Presentación</span>
          <label className="field">
            Descripción
            <textarea maxLength={500} value={form.description} onChange={set('description')} />
          </label>
          <div className="field">
            <span>Fotografías</span>
            {model ? (
              <PhotoManager modelId={model._id} colors={[]} canEdit={ws.can('products.update')} />
            ) : (
              <>
                {pending.length > 0 && (
                  <ul className="photo-pending" aria-label="Fotografías por subir">
                    {pending.map((p, i) => (
                      <li key={p.prepared.preview}>
                        <img src={p.prepared.preview} alt={'Vista previa: ' + p.name} />
                        {i === 0 && <span className="photo-card__badge" style={{ top: 4, left: 4 }}>Principal</span>}
                        <button type="button" className="btn btn--icon btn--sm" aria-label={'Quitar ' + p.name} onClick={() => setPending((list) => list.filter((x) => x !== p))}>
                          <Icon name="x" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <PhotoDropzone onFiles={(f) => void addPending(f)} disabled={saving} compact={pending.length > 0} />
                <span className="field__hint">La primera será la principal. Se suben al guardar el modelo.</span>
              </>
            )}
            {photoError && <Alert tone="error">{photoError}</Alert>}
          </div>
          <details className="advanced">
            <summary className="small muted">Fotografías externas por URL (avanzado)</summary>
            <label className="field">
              URL HTTPS, una por línea
              <textarea value={form.photos} onChange={set('photos')} placeholder="https://…" />
            </label>
          </details>
          {model && (
            <label className="field--check">
              <input type="checkbox" checked={form.isActive} onChange={set('isActive')} /> Modelo activo
            </label>
          )}
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar modelo'}
          </button>
        </div>
      </form>
    </Drawer>
  );
};

const VariantForm = ({
  model,
  variant,
  onClose,
  onSaved,
}: {
  model: Style;
  variant: Variant | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const [form, setForm] = useState(
    variant
      ? { sku: variant.sku, barcode: variant.barcode ?? '', sizeSystem: variant.sizeSystem, size: variant.size, color: variant.color, cost: variant.cost, price: variant.price, minStock: variant.minStock, imageUrl: variant.imageUrl ?? '', isActive: variant.isActive }
      : blankVariant,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canCost = ws.can('purchases.create') || ws.can('products.update');
  const set = (k: keyof typeof form, numeric = false) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({
      ...f,
      [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : numeric ? Number(e.target.value) : e.target.value,
    }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const { isActive, ...fields } = form;
      const data = {
        ...fields,
        barcode: fields.barcode || null,
        imageUrl: fields.imageUrl || null,
        ...(variant ? { isActive } : { companyId: ws.companyId, productId: model._id }),
      };
      await api('/catalog/variants' + (variant ? '/' + variant._id : ''), {
        method: variant ? 'PATCH' : 'POST',
        body: JSON.stringify(data),
      });
      await onSaved();
    } catch (err) {
      setError(errorText(err, 'No fue posible guardar la variante.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Drawer title={variant ? 'Editar variante' : 'Nueva variante'} subtitle={model.name} onClose={onClose}>
      <form className="stack" aria-label="Variante de calzado" onSubmit={(e) => void submit(e)}>
        <div className="form-section">
          <span className="form-section__title">Talla y color</span>
          <div className="form-grid form-grid--3">
            <label className="field">
              Sistema
              <select value={form.sizeSystem} onChange={set('sizeSystem')}>
                {['MX', 'EU', 'US', 'UK', 'CM'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Talla<span className="field__req" aria-hidden="true" /></span>
              <input required value={form.size} onChange={set('size')} placeholder="Ej. 25.5" inputMode="decimal" />
            </label>
            <label className="field">
              <span>Color<span className="field__req" aria-hidden="true" /></span>
              <input required maxLength={60} value={form.color} onChange={set('color')} placeholder="Ej. Negro" />
            </label>
          </div>
        </div>
        <div className="form-section">
          <span className="form-section__title">Identificación</span>
          <div className="form-grid form-grid--2">
            <label className="field">
              <span>SKU de variante<span className="field__req" aria-hidden="true" /></span>
              <input required maxLength={50} value={form.sku} onChange={set('sku')} placeholder={model.sku + '-25-NEG'} />
            </label>
            <label className="field">
              Código de barras
              <input value={form.barcode} onChange={set('barcode')} pattern="[A-Za-z0-9._\-]{3,64}" />
            </label>
          </div>
        </div>
        <div className="form-section">
          <span className="form-section__title">Precio y reposición</span>
          <div className="form-grid form-grid--3">
            <label className="field">
              <span>Precio MXN<span className="field__req" aria-hidden="true" /></span>
              <input required type="number" min={0} step="0.01" value={form.price} onChange={set('price', true)} />
            </label>
            {canCost && (
              <label className="field">
                Costo MXN
                <input type="number" min={0} step="0.01" value={form.cost} onChange={set('cost', true)} />
              </label>
            )}
            <div className="field">
              <label htmlFor="variant-min">Existencia mínima</label>
              <input id="variant-min" aria-describedby="variant-min-hint" type="number" min={0} step={1} value={form.minStock} onChange={set('minStock', true)} />
              <span className="field__hint" id="variant-min-hint">Por sucursal</span>
            </div>
          </div>
          <label className="field">
            Foto de la variante (URL HTTPS)
            <input type="url" value={form.imageUrl} onChange={set('imageUrl')} />
          </label>
          {variant && (
            <label className="field--check">
              <input type="checkbox" checked={form.isActive} onChange={set('isActive')} /> Variante activa
            </label>
          )}
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar variante'}
          </button>
        </div>
      </form>
    </Drawer>
  );
};

/** Alta asistida de varias variantes (curva de tallas × colores). Usa el mismo endpoint de alta individual. */
const SizeCurveForm = ({
  model,
  existing,
  onClose,
  onSingle,
  onSaved,
}: {
  model: Style;
  existing: Variant[];
  onClose: () => void;
  onSingle: () => void;
  onSaved: (created: number) => Promise<void>;
}) => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const [from, setFrom] = useState('22');
  const [to, setTo] = useState('27');
  const [step, setStep] = useState('1');
  const [colors, setColors] = useState('Negro');
  const [price, setPrice] = useState('');
  const [cost, setCost] = useState('');
  const [minStock, setMinStock] = useState('2');
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const preview = useMemo(() => {
    const a = Number(from),
      b = Number(to),
      s = Number(step);
    if (!(a > 0 && b >= a && s > 0) || (b - a) / s > 40) return [];
    const sizes: string[] = [];
    for (let x = a; x <= b + 1e-9; x += s) sizes.push(String(Math.round(x * 10) / 10));
    const list = colors.split(',').map((c) => c.trim().replace(/\s+/g, ' ')).filter(Boolean);
    return list.flatMap((color) =>
      sizes.map((size) => ({
        size,
        color,
        sku: (model.sku + '-' + size.replace('.', '') + '-' + color.normalize('NFD').replace(/[^\w]/g, '').toUpperCase().slice(0, 3)).slice(0, 50),
        exists: existing.some((v) => v.size === size && v.color.toLocaleLowerCase() === color.toLocaleLowerCase()),
      })),
    );
  }, [from, to, step, colors, model.sku, existing]);
  const pending = preview.filter((p) => !p.exists);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || !pending.length) return;
    setSaving(true);
    setErrors([]);
    let created = 0;
    const failed: string[] = [];
    for (const [i, p] of pending.entries()) {
      try {
        await api('/catalog/variants', {
          method: 'POST',
          body: JSON.stringify({
            companyId: ws.companyId,
            productId: model._id,
            sku: p.sku,
            sizeSystem: 'MX',
            size: p.size,
            color: p.color,
            price: Number(price),
            ...(cost ? { cost: Number(cost) } : {}),
            minStock: Number(minStock || 0),
          }),
        });
        created++;
      } catch (err) {
        failed.push(p.sku + ': ' + errorText(err, 'no se pudo crear'));
      }
      setProgress(i + 1);
    }
    setSaving(false);
    if (failed.length) {
      setErrors(failed);
      if (created) await onSaved(created).catch(() => undefined);
    } else await onSaved(created);
  };
  return (
    <Drawer title="Agregar curva de tallas" subtitle={model.name + ' · se crea una variante (SKU) por talla y color'} onClose={onClose}>
      <form className="stack" onSubmit={(e) => void submit(e)} aria-label="Curva de tallas">
        <div className="form-grid form-grid--3">
          <label className="field">
            Talla inicial (MX)
            <input required type="number" min={1} max={60} step="0.5" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="field">
            Talla final
            <input required type="number" min={1} max={60} step="0.5" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label className="field">
            Intervalo
            <select value={step} onChange={(e) => setStep(e.target.value)}>
              <option value="1">Cada talla</option>
              <option value="0.5">Medias tallas</option>
            </select>
          </label>
        </div>
        <label className="field">
          <span>Colores (separados por coma)<span className="field__req" aria-hidden="true" /></span>
          <input required value={colors} onChange={(e) => setColors(e.target.value)} placeholder="Negro, Café, Blanco" />
        </label>
        <div className="form-grid form-grid--3">
          <label className="field">
            <span>Precio MXN<span className="field__req" aria-hidden="true" /></span>
            <input required type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
          </label>
          {(ws.can('purchases.create') || ws.can('products.update')) && (
            <label className="field">
              Costo MXN
              <input type="number" min={0} step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} />
            </label>
          )}
          <label className="field">
            Mínimo por sucursal
            <input type="number" min={0} step={1} value={minStock} onChange={(e) => setMinStock(e.target.value)} />
          </label>
        </div>
        <div className="card">
          <div className="card__head" style={{ minHeight: 40 }}>
            <h3>Vista previa</h3>
            <span className="muted small">
              {pending.length} nuevas{preview.length - pending.length > 0 && ' · ' + (preview.length - pending.length) + ' ya existen'}
            </span>
          </div>
          <div className="table-wrap" style={{ maxHeight: 240 }}>
            <table className="table table--compact">
              <thead>
                <tr>
                  <th>SKU sugerido</th>
                  <th>Talla</th>
                  <th>Color</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((p) => (
                  <tr key={p.sku + p.color} style={{ opacity: p.exists ? 0.5 : 1 }}>
                    <td className="mono">{p.sku}</td>
                    <td>{p.size}</td>
                    <td>{p.exists ? p.color + ' (ya existe)' : p.color}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {saving && <div className="loading"><span className="spinner" /> Creando {progress} de {pending.length}…</div>}
        {errors.length > 0 && (
          <Alert tone="error" title="Algunas variantes no se crearon">
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              {errors.slice(0, 6).map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </Alert>
        )}
        <div className="form-actions" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="btn btn--link" onClick={onSingle}>
            Agregar una sola variante
          </button>
          <div className="btn-group">
            <button type="button" className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn--primary" disabled={saving || !pending.length || price === ''}>
              Crear {pending.length} variantes
            </button>
          </div>
        </div>
      </form>
    </Drawer>
  );
};
