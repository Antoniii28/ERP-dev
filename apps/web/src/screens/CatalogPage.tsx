import type { FootwearModel, FootwearVariant, PagedResult } from '@erp/types';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';

type Style = FootwearModel;
type Variant = FootwearVariant;
type Page<T> = PagedResult<T>;
const blankStyle = {
  sku: '',
  name: '',
  brand: '',
  model: '',
  category: '',
  description: '',
  photos: '',
  isActive: true,
};
const blankVariant = {
  sku: '',
  barcode: '',
  sizeSystem: 'MX',
  size: '',
  color: '',
  cost: 0,
  price: 0,
  minStock: 0,
  imageUrl: '',
  isActive: true,
};
export const CatalogPage = () => {
  const { user, api } = useAuth();
  const permissions = user?.roles.flatMap((role) => role.permissions) ?? [];
  const can = (key: string) => permissions.includes('*') || permissions.includes(key);
  const read = can('products.read'),
    create = can('products.create'),
    update = can('products.update'),
    enabled = read || create || update;
  const [companies, setCompanies] = useState<{ _id: string; name: string }[]>([]),
    [companyId, setCompanyId] = useState(user?.companyId ?? '');
  const [models, setModels] = useState<Page<Style>>({ items: [], total: 0, page: 1, limit: 12 }),
    [variants, setVariants] = useState<Page<Variant>>({ items: [], total: 0, page: 1, limit: 25 });
  const [selected, setSelected] = useState<Style | null>(null),
    [q, setQ] = useState(''),
    [active, setActive] = useState('true'),
    [brand, setBrand] = useState(''),
    [category, setCategory] = useState(''),
    [modelPage, setModelPage] = useState(1),
    [variantPage, setVariantPage] = useState(1);
  const [styleForm, setStyleForm] = useState(blankStyle),
    [variantForm, setVariantForm] = useState(blankVariant),
    [editingStyle, setEditingStyle] = useState<string | null>(null),
    [editingVariant, setEditingVariant] = useState<string | null>(null);
  const [loading, setLoading] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(''),
    [success, setSuccess] = useState('');
  const generation = useRef(0);
  const load = useCallback(async () => {
    const requestId = ++generation.current;
    if (!enabled) return;
    setLoading(true);
    setError('');
    try {
      const scope = companyId ? '&companyId=' + encodeURIComponent(companyId) : '';
      const common =
        '&q=' +
        encodeURIComponent(q) +
        '&active=' +
        active +
        '&brand=' +
        encodeURIComponent(brand) +
        '&category=' +
        encodeURIComponent(category) +
        scope;
      const [lookup, modelData, variantData] = await Promise.all([
        api<{ companies: { _id: string; name: string }[] }>('/operations/lookups'),
        api<Page<Style>>('/catalog/models?page=' + modelPage + '&limit=12' + common),
        read
          ? api<Page<Variant>>(
              '/catalog/variants?page=' +
                variantPage +
                '&limit=25' +
                common +
                (selected ? '&productId=' + selected._id : ''),
            )
          : Promise.resolve({ items: [], total: 0, page: 1, limit: 25 }),
      ]);
      if (requestId !== generation.current) return;
      setCompanies(lookup.companies);
      setCompanyId((current) => current || user?.companyId || lookup.companies[0]?._id || '');
      setModels(modelData);
      setVariants(variantData);
    } catch (e) {
      if (requestId === generation.current)
        setError(e instanceof Error ? e.message : 'No fue posible cargar el catálogo');
    } finally {
      if (requestId === generation.current) setLoading(false);
    }
  }, [
    api,
    companyId,
    q,
    active,
    brand,
    category,
    modelPage,
    variantPage,
    selected,
    read,
    enabled,
    user?.companyId,
  ]);
  useEffect(() => {
    void load();
    return () => {
      generation.current += 1;
    };
  }, [load]);
  const choose = (model: Style) => {
    setSelected(model);
    setVariantPage(1);
    setEditingVariant(null);
    setVariantForm(blankVariant);
  };
  const saveStyle = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      const { photos, isActive, ...fields } = styleForm;
      const data = {
        ...fields,
        imageUrls: photos
          .split(/\r?\n/)
          .map((value) => value.trim())
          .filter(Boolean),
        ...(editingStyle ? { isActive } : { companyId }),
      };
      const model = await api<Style>('/catalog/models' + (editingStyle ? '/' + editingStyle : ''), {
        method: editingStyle ? 'PATCH' : 'POST',
        body: JSON.stringify(data),
      });
      setSelected(model);
      setEditingStyle(null);
      setStyleForm(blankStyle);
      setSuccess('Modelo guardado.');
      setQ('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible guardar el modelo');
    } finally {
      setSaving(false);
    }
  };
  const saveVariant = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !selected) return;
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      const { isActive, ...fields } = variantForm;
      const data = {
        ...fields,
        barcode: fields.barcode || null,
        imageUrl: fields.imageUrl || null,
        ...(editingVariant ? { isActive } : { companyId, productId: selected._id }),
      };
      await api('/catalog/variants' + (editingVariant ? '/' + editingVariant : ''), {
        method: editingVariant ? 'PATCH' : 'POST',
        body: JSON.stringify(data),
      });
      setEditingVariant(null);
      setVariantForm(blankVariant);
      setSuccess('Variante guardada.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible guardar la variante');
    } finally {
      setSaving(false);
    }
  };
  const editModel = (model: Style) => {
    setEditingStyle(model._id);
    setStyleForm({
      sku: model.sku,
      name: model.name,
      brand: model.brand,
      model: model.model,
      category: model.category,
      description: model.description ?? '',
      photos: model.imageUrls.join('\n'),
      isActive: model.isActive,
    });
  };
  const editVariant = (variant: Variant) => {
    if (!variant.productId) {
      setError('El modelo no está disponible');
      return;
    }
    setSelected({ ...variant.productId, companyId: variant.companyId });
    setEditingVariant(variant._id);
    setVariantForm({
      sku: variant.sku,
      barcode: variant.barcode ?? '',
      sizeSystem: variant.sizeSystem,
      size: variant.size,
      color: variant.color,
      cost: variant.cost,
      price: variant.price,
      minStock: variant.minStock,
      imageUrl: variant.imageUrl ?? '',
      isActive: variant.isActive,
    });
  };
  if (!enabled)
    return (
      <section>
        <h1>Catálogo de calzado</h1>
        <p>Tu rol no tiene acceso a este módulo.</p>
      </section>
    );
  return (
    <section>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Zapatería</span>
          <h1>Catálogo de calzado</h1>
          <p>Administra modelos y SKU por talla y color, con precios y fotografías por empresa.</p>
        </div>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="form-success" role="status">
          {success}
        </p>
      )}
      <div className="catalog-toolbar info-card">
        <label>
          Empresa
          <select
            value={companyId}
            disabled={Boolean(user?.companyId)}
            onChange={(e) => {
              setCompanyId(e.target.value);
              setSelected(null);
              setModelPage(1);
              setVariantPage(1);
              setEditingStyle(null);
              setEditingVariant(null);
            }}
          >
            <option value="">Selecciona empresa</option>
            {companies.map((company) => (
              <option key={company._id} value={company._id}>
                {company.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Buscar modelo, marca, SKU o código
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setModelPage(1);
              setVariantPage(1);
            }}
          />
        </label>
        <label>
          Marca exacta
          <input
            value={brand}
            onChange={(e) => {
              setBrand(e.target.value);
              setSelected(null);
              setModelPage(1);
              setVariantPage(1);
            }}
            list="catalog-brands"
          />
          <datalist id="catalog-brands">
            {[...new Set(models.items.map((model) => model.brand))].map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
        </label>
        <label>
          Categoría exacta
          <input
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setSelected(null);
              setModelPage(1);
              setVariantPage(1);
            }}
            list="catalog-categories"
          />
          <datalist id="catalog-categories">
            {[...new Set(models.items.map((model) => model.category))].map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
        </label>
        <label>
          Estado
          <select
            value={active}
            onChange={(e) => {
              setActive(e.target.value);
              setModelPage(1);
              setVariantPage(1);
            }}
          >
            <option value="true">Activos</option>
            <option value="false">Inactivos</option>
            <option value="all">Todos</option>
          </select>
        </label>
        <button type="button" onClick={() => void load()} disabled={loading}>
          Actualizar
        </button>
      </div>
      {loading && <p role="status">Cargando catálogo…</p>}
      <div className="catalog-models">
        {models.items.map((model) => (
          <article
            className={
              'info-card catalog-model ' + (selected?._id === model._id ? 'is-selected' : '')
            }
            key={model._id}
          >
            {model.imageUrls[0] ? (
              <img src={model.imageUrls[0]} alt={model.name} loading="lazy" />
            ) : (
              <div className="catalog-photo-placeholder">Sin fotografía</div>
            )}
            <span className="eyebrow">{model.brand}</span>
            <h2>{model.name}</h2>
            <p>
              {model.model} · {model.category}
            </p>
            <small>
              {model.sku} · {model.isActive ? 'Activo' : 'Inactivo'}
            </small>
            <div className="catalog-actions">
              <button type="button" onClick={() => choose(model)}>
                Ver variantes
              </button>
              {update && (
                <button type="button" onClick={() => editModel(model)}>
                  Editar modelo
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {!loading && !models.items.length && <p>No hay modelos que coincidan con estos filtros.</p>}
      <div className="catalog-pagination">
        <button
          type="button"
          disabled={modelPage <= 1}
          onClick={() => setModelPage((value) => value - 1)}
        >
          Modelos anteriores
        </button>
        <span>
          {models.total} modelos · página {modelPage}
        </span>
        <button
          type="button"
          disabled={modelPage * models.limit >= models.total}
          onClick={() => setModelPage((value) => value + 1)}
        >
          Modelos siguientes
        </button>
      </div>
      {selected && (
        <div className="catalog-selection">
          <strong>Modelo seleccionado: {selected.name}</strong>
          <button
            type="button"
            onClick={() => {
              setSelected(null);
              setEditingVariant(null);
              setVariantForm(blankVariant);
              setVariantPage(1);
            }}
          >
            Mostrar todos los SKU
          </button>
        </div>
      )}
      {read && (
        <div className="info-card catalog-table">
          <h2>Variantes</h2>
          <p className="catalog-scroll-hint">Desliza la tabla para ver precios y acciones.</p>
          <div
            className="table-scroll"
            role="region"
            aria-label="Tabla de variantes desplazable"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th>Modelo / SKU</th>
                  <th>Talla</th>
                  <th>Color</th>
                  <th>Código de barras</th>
                  <th>Precio / costo</th>
                  <th>Estado</th>
                  {update && <th>Acción</th>}
                </tr>
              </thead>
              <tbody>
                {variants.items.map((variant) => (
                  <tr key={variant._id}>
                    <td>
                      {variant.productId?.name ?? 'Modelo no disponible'}
                      <small>{variant.sku}</small>
                    </td>
                    <td>
                      {variant.sizeSystem} {variant.size}
                    </td>
                    <td>{variant.color}</td>
                    <td>{variant.barcode || 'Sin código'}</td>
                    <td>
                      $ {variant.price.toFixed(2)}
                      <small>Costo $ {variant.cost.toFixed(2)}</small>
                    </td>
                    <td>
                      {variant.isActive && variant.productId?.isActive ? 'Activo' : 'Inactivo'}
                    </td>
                    {update && (
                      <td>
                        <button type="button" onClick={() => editVariant(variant)}>
                          Editar variante
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!variants.items.length && <p>No hay variantes que coincidan.</p>}
          <div className="catalog-pagination">
            <button
              type="button"
              disabled={variantPage <= 1}
              onClick={() => setVariantPage((value) => value - 1)}
            >
              SKU anteriores
            </button>
            <span>
              {variants.total} SKU · página {variantPage}
            </span>
            <button
              type="button"
              disabled={variantPage * variants.limit >= variants.total}
              onClick={() => setVariantPage((value) => value + 1)}
            >
              SKU siguientes
            </button>
          </div>
        </div>
      )}
      <details
        className="editor-disclosure"
        open={editingStyle || editingVariant ? true : undefined}
      >
        <summary>Agregar o editar modelos y variantes</summary>
        <div className="operations-grid">
          {(editingStyle ? update : create) && (
            <form
              className="info-card admin-form"
              aria-label="Modelo de calzado"
              onSubmit={(event) => void saveStyle(event)}
            >
              <h2>{editingStyle ? 'Editar modelo' : 'Nuevo modelo'}</h2>
              <label>
                Código de modelo
                <input
                  required
                  maxLength={50}
                  value={styleForm.sku}
                  onChange={(e) => setStyleForm({ ...styleForm, sku: e.target.value })}
                />
              </label>
              <label>
                Nombre comercial
                <input
                  required
                  minLength={2}
                  maxLength={160}
                  value={styleForm.name}
                  onChange={(e) => setStyleForm({ ...styleForm, name: e.target.value })}
                />
              </label>
              <label>
                Marca
                <input
                  required
                  maxLength={80}
                  value={styleForm.brand}
                  onChange={(e) => setStyleForm({ ...styleForm, brand: e.target.value })}
                />
              </label>
              <label>
                Modelo
                <input
                  required
                  maxLength={100}
                  value={styleForm.model}
                  onChange={(e) => setStyleForm({ ...styleForm, model: e.target.value })}
                />
              </label>
              <label>
                Categoría
                <input
                  required
                  maxLength={80}
                  value={styleForm.category}
                  onChange={(e) => setStyleForm({ ...styleForm, category: e.target.value })}
                />
              </label>
              <label>
                Descripción
                <textarea
                  maxLength={500}
                  value={styleForm.description}
                  onChange={(e) => setStyleForm({ ...styleForm, description: e.target.value })}
                />
              </label>
              <label>
                Fotografías (una URL por línea)
                <textarea
                  value={styleForm.photos}
                  onChange={(e) => setStyleForm({ ...styleForm, photos: e.target.value })}
                />
              </label>
              {editingStyle && (
                <label>
                  <input
                    type="checkbox"
                    checked={styleForm.isActive}
                    onChange={(e) => setStyleForm({ ...styleForm, isActive: e.target.checked })}
                  />
                  Modelo activo
                </label>
              )}
              <button className="primary-button" disabled={saving || !companyId}>
                Guardar modelo
              </button>
              {editingStyle && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingStyle(null);
                    setStyleForm(blankStyle);
                  }}
                >
                  Cancelar edición de modelo
                </button>
              )}
            </form>
          )}
          {(editingVariant ? update : create) && (
            <form
              className="info-card admin-form"
              aria-label="Variante de calzado"
              onSubmit={(event) => void saveVariant(event)}
            >
              <h2>{editingVariant ? 'Editar variante' : 'Nueva variante'}</h2>
              <p>
                {selected
                  ? 'Modelo: ' + selected.name
                  : 'Selecciona Ver variantes en un modelo para registrar sus SKU.'}
              </p>
              <label>
                SKU de variante
                <input
                  required
                  maxLength={50}
                  value={variantForm.sku}
                  onChange={(e) => setVariantForm({ ...variantForm, sku: e.target.value })}
                />
              </label>
              <label>
                Código de barras
                <input
                  maxLength={64}
                  value={variantForm.barcode}
                  onChange={(e) => setVariantForm({ ...variantForm, barcode: e.target.value })}
                />
              </label>
              <div className="form-row">
                <label>
                  Sistema de talla
                  <select
                    value={variantForm.sizeSystem}
                    onChange={(e) => setVariantForm({ ...variantForm, sizeSystem: e.target.value })}
                  >
                    {['MX', 'EU', 'US', 'UK', 'CM'].map((system) => (
                      <option key={system}>{system}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Talla
                  <input
                    required
                    placeholder="24.5"
                    value={variantForm.size}
                    onChange={(e) => setVariantForm({ ...variantForm, size: e.target.value })}
                  />
                </label>
                <label>
                  Color
                  <input
                    required
                    maxLength={60}
                    value={variantForm.color}
                    onChange={(e) => setVariantForm({ ...variantForm, color: e.target.value })}
                  />
                </label>
              </div>
              <div className="form-row">
                <label>
                  Precio MXN
                  <input
                    type="number"
                    required
                    min="0"
                    max="1000000000"
                    step="0.01"
                    value={variantForm.price}
                    onChange={(e) =>
                      setVariantForm({ ...variantForm, price: Number(e.target.value) })
                    }
                  />
                </label>
                <label>
                  Costo MXN
                  <input
                    type="number"
                    required
                    min="0"
                    max="1000000000"
                    step="0.01"
                    value={variantForm.cost}
                    onChange={(e) =>
                      setVariantForm({ ...variantForm, cost: Number(e.target.value) })
                    }
                  />
                </label>
                <label>
                  Stock mínimo
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={variantForm.minStock}
                    onChange={(e) =>
                      setVariantForm({ ...variantForm, minStock: Number(e.target.value) })
                    }
                  />
                </label>
              </div>
              <label>
                Foto de la variante
                <input
                  type="url"
                  value={variantForm.imageUrl}
                  onChange={(e) => setVariantForm({ ...variantForm, imageUrl: e.target.value })}
                />
              </label>
              {editingVariant && (
                <label>
                  <input
                    type="checkbox"
                    checked={variantForm.isActive}
                    onChange={(e) => setVariantForm({ ...variantForm, isActive: e.target.checked })}
                  />
                  Variante activa
                </label>
              )}
              <button
                className="primary-button"
                disabled={saving || !selected || (!editingVariant && !selected.isActive)}
              >
                Guardar variante
              </button>
              {editingVariant && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingVariant(null);
                    setVariantForm(blankVariant);
                  }}
                >
                  Cancelar edición de variante
                </button>
              )}
            </form>
          )}
        </div>
      </details>
    </section>
  );
};
