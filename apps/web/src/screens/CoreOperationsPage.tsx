import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { ProductLifecycle } from '../components/ProductLifecycle';

type Company = { _id: string; name: string };
type Branch = { _id: string; name: string; companyId: Company | string };
type Party = {
  _id: string;
  name: string;
  email?: string;
  phone?: string;
  taxId?: string;
  address?: string;
  isActive: boolean;
  companyId: Company | string;
};
type Product = {
  isActive: boolean;
  _id: string;
  name: string;
  sku: string;
  category?: string;
  cost: number;
  price: number;
  minStock: number;
  companyId: Company | string;
};
type Stock = {
  _id: string;
  quantity: number;
  branchId: { name: string; code: string };
  productId: { name: string; sku: string; minStock: number };
};
type PartyEdit = {
  isActive: boolean;
  name: string;
  email: string;
  phone: string;
  taxId: string;
  address: string;
};
type ProductEdit = {
  isActive: boolean;
  sku: string;
  name: string;
  category: string;
  cost: number;
  price: number;
  minStock: number;
};

export const CoreOperationsPage = ({
  view = 'all',
}: {
  view?: 'all' | 'customers' | 'suppliers';
}) => {
  const { user, api } = useAuth();
  const can = useCallback(
    (permission: string) =>
      ((view === 'all' || permission.startsWith(view + '.')) &&
        user?.roles.some(
          (role) => role.permissions.includes('*') || role.permissions.includes(permission),
        )) ??
      false,
    [user, view],
  );
  const [contactQuery, setContactQuery] = useState('');
  const [companies, setCompanies] = useState<Company[]>([]),
    [branches, setBranches] = useState<Branch[]>([]),
    [customers, setCustomers] = useState<Party[]>([]),
    [suppliers, setSuppliers] = useState<Party[]>([]),
    [products, setProducts] = useState<Product[]>([]),
    [stocks, setStocks] = useState<Stock[]>([]),
    [error, setError] = useState('');
  const [saving, setSaving] = useState(false),
    [success, setSuccess] = useState('');
  const [customer, setCustomer] = useState({
    companyId: '',
    name: '',
    email: '',
    phone: '',
    taxId: '',
    address: '',
  });
  const [supplier, setSupplier] = useState({ ...customer });
  const [product, setProduct] = useState({
    companyId: '',
    sku: '',
    name: '',
    category: '',
    cost: 0,
    price: 0,
    minStock: 0,
  });
  const [stock, setStock] = useState({ companyId: '', branchId: '', productId: '', quantity: 0 });
  const [editing, setEditing] = useState<{
    kind: 'customer' | 'supplier' | 'product';
    id: string;
  } | null>(null);
  const [partyEdit, setPartyEdit] = useState<PartyEdit | null>(null);
  const [productEdit, setProductEdit] = useState<ProductEdit | null>(null);
  const load = useCallback(async () => {
    try {
      setError('');
      const lookups = await api<{ companies: Company[]; branches: Branch[]; products: Product[] }>(
        '/operations/lookups',
      );
      const cs = lookups.companies;
      setCompanies(cs);
      const first = cs[0]?._id ?? '';
      setCustomer((x) => ({ ...x, companyId: x.companyId || first }));
      setSupplier((x) => ({ ...x, companyId: x.companyId || first }));
      setProduct((x) => ({ ...x, companyId: x.companyId || first }));
      setStock((x) => ({ ...x, companyId: x.companyId || first }));
      setBranches(lookups.branches);
      setProducts(lookups.products);
      if (can('customers.read')) setCustomers(await api<Party[]>('/customers'));
      if (can('suppliers.read')) setSuppliers(await api<Party[]>('/suppliers'));
      if (can('products.read')) setProducts(await api<Product[]>('/products'));
      if (can('inventory.read')) setStocks(await api<Stock[]>('/inventory'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar datos');
    }
  }, [api, can]);
  useEffect(() => {
    void load();
  }, [load]);
  const submit = async (e: FormEvent, path: string, data: object, reset: () => void) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await api(path, { method: 'POST', body: JSON.stringify(data) });
      reset();
      setSuccess('Registro guardado correctamente.');
      await load();
    } catch (x) {
      setError(x instanceof Error ? x.message : 'No fue posible guardar');
    } finally {
      setSaving(false);
    }
  };
  const setQty = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await api('/inventory', { method: 'PUT', body: JSON.stringify(stock) });
      setSuccess('Registro guardado correctamente.');
      await load();
    } catch (x) {
      setError(x instanceof Error ? x.message : 'No fue posible actualizar inventario');
    } finally {
      setSaving(false);
    }
  };
  const startPartyEdit = (kind: 'customer' | 'supplier', x: Party) => {
    setEditing({ kind, id: x._id });
    setProductEdit(null);
    setPartyEdit({
      name: x.name,
      email: x.email ?? '',
      phone: x.phone ?? '',
      taxId: x.taxId ?? '',
      address: x.address ?? '',
      isActive: x.isActive,
    });
  };
  const startProductEdit = (x: Product) => {
    setEditing({ kind: 'product', id: x._id });
    setPartyEdit(null);
    setProductEdit({
      sku: x.sku,
      isActive: x.isActive,
      name: x.name,
      category: x.category ?? '',
      cost: x.cost ?? 0,
      price: x.price,
      minStock: x.minStock,
    });
  };
  const cancelEdit = () => {
    setEditing(null);
    setPartyEdit(null);
    setProductEdit(null);
  };
  const saveParty = async () => {
    if (!editing || editing.kind === 'product' || !partyEdit || saving) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await api(`/${editing.kind === 'customer' ? 'customers' : 'suppliers'}/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(partyEdit),
      });
      cancelEdit();
      setSuccess('Registro guardado correctamente.');
      await load();
    } catch (x) {
      setError(x instanceof Error ? x.message : 'No fue posible actualizar');
    } finally {
      setSaving(false);
    }
  };
  const saveProduct = async () => {
    if (!editing || editing.kind !== 'product' || !productEdit || saving) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await api(`/products/${editing.id}`, { method: 'PATCH', body: JSON.stringify(productEdit) });
      cancelEdit();
      setSuccess('Registro guardado correctamente.');
      await load();
    } catch (x) {
      setError(x instanceof Error ? x.message : 'No fue posible actualizar producto');
    } finally {
      setSaving(false);
    }
  };
  const companyOptions = companies.map((c) => (
    <option key={c._id} value={c._id}>
      {c.name}
    </option>
  ));
  const partyList = (kind: 'customer' | 'supplier', items: Party[]) => (
    <div className="data-list">
      {items
        .filter((x) =>
          [x.name, x.email, x.phone]
            .join(' ')
            .toLocaleLowerCase()
            .includes(contactQuery.toLocaleLowerCase()),
        )
        .map((x) => (
          <article key={x._id}>
            {editing?.kind === kind && editing.id === x._id && partyEdit ? (
              <div className="admin-form">
                <input
                  aria-label="Editar contacto name"
                  value={partyEdit.name}
                  onChange={(e) => setPartyEdit({ ...partyEdit, name: e.target.value })}
                />
                <input
                  type="email"
                  aria-label="Editar contacto email"
                  value={partyEdit.email}
                  onChange={(e) => setPartyEdit({ ...partyEdit, email: e.target.value })}
                />
                <input
                  aria-label="Editar contacto phone"
                  value={partyEdit.phone}
                  onChange={(e) => setPartyEdit({ ...partyEdit, phone: e.target.value })}
                />
                <input
                  placeholder="RFC / Identificador fiscal"
                  aria-label="Editar contacto taxId"
                  value={partyEdit.taxId}
                  onChange={(e) => setPartyEdit({ ...partyEdit, taxId: e.target.value })}
                />
                <input
                  placeholder="Dirección"
                  aria-label="Editar contacto address"
                  value={partyEdit.address}
                  onChange={(e) => setPartyEdit({ ...partyEdit, address: e.target.value })}
                />
                <label>
                  <input
                    type="checkbox"
                    checked={partyEdit.isActive}
                    onChange={(e) => setPartyEdit({ ...partyEdit, isActive: e.target.checked })}
                  />
                  Registro activo
                </label>
                <div>
                  <button className="primary-button" type="button" onClick={() => void saveParty()}>
                    Guardar
                  </button>
                  <button type="button" onClick={cancelEdit}>
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <strong>
                    {x.name} {x.isActive === false ? '(Inactivo)' : ''}
                  </strong>
                  <span>
                    {x.email || 'Sin correo'} · {x.phone || 'Sin teléfono'}
                  </span>
                </div>
                {can(`${kind}s.update`) && (
                  <button type="button" onClick={() => startPartyEdit(kind, x)}>
                    Editar
                  </button>
                )}
              </>
            )}
          </article>
        ))}
    </div>
  );
  if (view !== 'all' && !can(view + '.read') && !can(view + '.create'))
    return (
      <section>
        <h1>{view === 'customers' ? 'Clientes' : 'Proveedores'}</h1>
        <p>No tienes permisos para este módulo.</p>
      </section>
    );
  return (
    <section aria-busy={saving} className={view !== 'all' ? 'contact-workspace' : undefined}>
      <fieldset disabled={saving} className="operation-fieldset">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Operación</span>
            <h1>
              {view === 'customers'
                ? 'Clientes'
                : view === 'suppliers'
                  ? 'Proveedores'
                  : 'Operaciones maestras'}
            </h1>
            <p>
              {view === 'customers'
                ? 'Contactos de tu tienda, listos para la próxima venta.'
                : view === 'suppliers'
                  ? 'Administra quién abastece tu catálogo y tus compras.'
                  : 'Herramientas de compatibilidad para registros anteriores.'}
            </p>
          </div>
        </div>
        {view !== 'all' && (
          <label className="search-contacts">
            Buscar contacto
            <input
              value={contactQuery}
              placeholder="Nombre, correo o teléfono"
              onChange={(e) => setContactQuery(e.target.value)}
            />
          </label>
        )}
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
        <div className="operations-grid">
          {can('customers.create') && (
            <form
              className="info-card admin-form"
              onSubmit={(e) =>
                void submit(e, '/customers', customer, () =>
                  setCustomer((x) => ({
                    ...x,
                    name: '',
                    email: '',
                    phone: '',
                    taxId: '',
                    address: '',
                  })),
                )
              }
            >
              <h2>Nuevo cliente</h2>
              <select
                value={customer.companyId}
                onChange={(e) => setCustomer({ ...customer, companyId: e.target.value })}
              >
                {companyOptions}
              </select>
              <label>
                Nombre
                <input
                  placeholder="Nombre"
                  value={customer.name}
                  onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
                  required
                />
              </label>
              <label>
                Correo
                <input
                  placeholder="Correo"
                  value={customer.email}
                  onChange={(e) => setCustomer({ ...customer, email: e.target.value })}
                />
              </label>
              <label>
                Teléfono
                <input
                  placeholder="Teléfono"
                  value={customer.phone}
                  onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
                />
              </label>
              <button className="primary-button">Crear cliente</button>
            </form>
          )}
          {can('suppliers.create') && (
            <form
              className="info-card admin-form"
              onSubmit={(e) =>
                void submit(e, '/suppliers', supplier, () =>
                  setSupplier((x) => ({
                    ...x,
                    name: '',
                    email: '',
                    phone: '',
                    taxId: '',
                    address: '',
                  })),
                )
              }
            >
              <h2>Nuevo proveedor</h2>
              <select
                value={supplier.companyId}
                onChange={(e) => setSupplier({ ...supplier, companyId: e.target.value })}
              >
                {companyOptions}
              </select>
              <label>
                Nombre
                <input
                  placeholder="Nombre"
                  value={supplier.name}
                  onChange={(e) => setSupplier({ ...supplier, name: e.target.value })}
                  required
                />
              </label>
              <label>
                Correo
                <input
                  placeholder="Correo"
                  value={supplier.email}
                  onChange={(e) => setSupplier({ ...supplier, email: e.target.value })}
                />
              </label>
              <label>
                Teléfono
                <input
                  placeholder="Teléfono"
                  value={supplier.phone}
                  onChange={(e) => setSupplier({ ...supplier, phone: e.target.value })}
                />
              </label>
              <button className="primary-button">Crear proveedor</button>
            </form>
          )}
          {can('products.create') && (
            <form
              className="info-card admin-form"
              onSubmit={(e) =>
                void submit(e, '/products', product, () =>
                  setProduct((x) => ({
                    ...x,
                    sku: '',
                    name: '',
                    category: '',
                    cost: 0,
                    price: 0,
                    minStock: 0,
                  })),
                )
              }
            >
              <h2>Nuevo producto</h2>
              <select
                value={product.companyId}
                onChange={(e) => setProduct({ ...product, companyId: e.target.value })}
              >
                {companyOptions}
              </select>
              <input
                placeholder="SKU"
                value={product.sku}
                onChange={(e) => setProduct({ ...product, sku: e.target.value })}
                required
              />
              <label>
                Nombre
                <input
                  placeholder="Nombre"
                  value={product.name}
                  onChange={(e) => setProduct({ ...product, name: e.target.value })}
                  required
                />
              </label>
              <input
                placeholder="Categoría"
                value={product.category}
                onChange={(e) => setProduct({ ...product, category: e.target.value })}
              />
              <div className="form-row">
                <input
                  type="number"
                  min="0"
                  placeholder="Costo"
                  value={product.cost}
                  onChange={(e) => setProduct({ ...product, cost: Number(e.target.value) })}
                />
                <input
                  type="number"
                  min="0"
                  placeholder="Precio"
                  value={product.price}
                  onChange={(e) => setProduct({ ...product, price: Number(e.target.value) })}
                />
                <input
                  type="number"
                  min="0"
                  placeholder="Stock mín."
                  value={product.minStock}
                  onChange={(e) => setProduct({ ...product, minStock: Number(e.target.value) })}
                />
              </div>
              <button className="primary-button">Crear producto</button>
            </form>
          )}
          {can('inventory.update') && (
            <form className="info-card admin-form" onSubmit={setQty}>
              <h2>Actualizar existencia</h2>
              <select
                value={stock.companyId}
                onChange={(e) =>
                  setStock({ ...stock, companyId: e.target.value, branchId: '', productId: '' })
                }
              >
                {companyOptions}
              </select>
              <select
                value={stock.branchId}
                onChange={(e) => setStock({ ...stock, branchId: e.target.value })}
              >
                <option value="">Sucursal</option>
                {branches
                  .filter(
                    (b) =>
                      (typeof b.companyId === 'string' ? b.companyId : b.companyId._id) ===
                      stock.companyId,
                  )
                  .map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name}
                    </option>
                  ))}
              </select>
              <select
                value={stock.productId}
                onChange={(e) => setStock({ ...stock, productId: e.target.value })}
              >
                <option value="">Producto</option>
                {products
                  .filter(
                    (p) =>
                      (typeof p.companyId === 'string' ? p.companyId : p.companyId._id) ===
                      stock.companyId,
                  )
                  .map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} · {p.sku}
                    </option>
                  ))}
              </select>
              <input
                type="number"
                min="0"
                value={stock.quantity}
                onChange={(e) => setStock({ ...stock, quantity: Number(e.target.value) })}
              />
              <button className="primary-button">Guardar existencia</button>
            </form>
          )}
        </div>
        <div className="operations-grid">
          {can('customers.read') && (
            <div className="info-card">
              <h2>Clientes</h2>
              {partyList('customer', customers)}
            </div>
          )}
          {can('suppliers.read') && (
            <div className="info-card">
              <h2>Proveedores</h2>
              {partyList('supplier', suppliers)}
            </div>
          )}
          {can('products.read') && (
            <div className="info-card">
              <h2>Productos</h2>
              <div className="data-list">
                {products.map((x) => (
                  <article key={x._id}>
                    {editing?.kind === 'product' && editing.id === x._id && productEdit ? (
                      <div className="admin-form">
                        <input
                          aria-label="Editar producto sku"
                          value={productEdit.sku}
                          onChange={(e) => setProductEdit({ ...productEdit, sku: e.target.value })}
                        />
                        <input
                          aria-label="Editar producto name"
                          value={productEdit.name}
                          onChange={(e) => setProductEdit({ ...productEdit, name: e.target.value })}
                        />
                        <input
                          aria-label="Editar producto category"
                          value={productEdit.category}
                          onChange={(e) =>
                            setProductEdit({ ...productEdit, category: e.target.value })
                          }
                        />
                        <div className="form-row">
                          <input
                            type="number"
                            min="0"
                            aria-label="Editar producto cost"
                            value={productEdit.cost}
                            onChange={(e) =>
                              setProductEdit({ ...productEdit, cost: Number(e.target.value) })
                            }
                          />
                          <input
                            type="number"
                            min="0"
                            aria-label="Editar producto price"
                            value={productEdit.price}
                            onChange={(e) =>
                              setProductEdit({ ...productEdit, price: Number(e.target.value) })
                            }
                          />
                          <input
                            type="number"
                            min="0"
                            aria-label="Editar producto minStock"
                            value={productEdit.minStock}
                            onChange={(e) =>
                              setProductEdit({ ...productEdit, minStock: Number(e.target.value) })
                            }
                          />
                        </div>
                        <label>
                          <input
                            type="checkbox"
                            checked={productEdit.isActive}
                            onChange={(e) =>
                              setProductEdit({ ...productEdit, isActive: e.target.checked })
                            }
                          />
                          Producto activo
                        </label>
                        <div>
                          <button
                            className="primary-button"
                            type="button"
                            onClick={() => void saveProduct()}
                          >
                            Guardar
                          </button>
                          <button type="button" onClick={cancelEdit}>
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div>
                          <strong>
                            {x.name} {x.isActive === false ? '(Inactivo)' : ''}
                          </strong>
                          <span>
                            {x.sku} · ${x.price.toFixed(2)}
                          </span>
                        </div>
                        <div className="btn-group" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {can('products.update') && (
                            <button type="button" onClick={() => startProductEdit(x)}>
                              Editar
                            </button>
                          )}
                          <ProductLifecycle
                            kind="legacy"
                            product={{ _id: x._id, name: x.name, isActive: x.isActive !== false }}
                            canArchive={can('products.update')}
                            canDelete={can('products.delete')}
                            onArchived={load}
                            onDeleted={load}
                          />
                        </div>
                      </>
                    )}
                  </article>
                ))}
              </div>
            </div>
          )}
          {can('inventory.read') && (
            <div className="info-card">
              <h2>Inventario</h2>
              <div className="data-list">
                {stocks.map((x) => (
                  <article key={x._id}>
                    <div>
                      <strong>{x.productId.name}</strong>
                      <span>
                        {x.branchId.name} · {x.quantity} unidades
                      </span>
                    </div>
                    <b>{x.quantity <= x.productId.minStock ? 'Stock bajo' : 'Disponible'}</b>
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>
      </fieldset>
    </section>
  );
};
