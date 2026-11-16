import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';

type Company = { _id: string; name: string };
type Branch = { _id: string; name: string; companyId: Company | string };
type Party = {
  _id: string;
  name: string;
  email?: string;
  phone?: string;
  taxId?: string;
  address?: string;
  companyId: Company | string;
};
type Product = {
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
type PartyEdit = { name: string; email: string; phone: string; taxId: string; address: string };
type ProductEdit = {
  sku: string;
  name: string;
  category: string;
  cost: number;
  price: number;
  minStock: number;
};

export const CoreOperationsPage = () => {
  const { user, api } = useAuth();
  const can = useCallback(
    (permission: string) =>
      user?.roles.some(
        (role) => role.permissions.includes('*') || role.permissions.includes(permission),
      ) ?? false,
    [user],
  );
  const [companies, setCompanies] = useState<Company[]>([]),
    [branches, setBranches] = useState<Branch[]>([]),
    [customers, setCustomers] = useState<Party[]>([]),
    [suppliers, setSuppliers] = useState<Party[]>([]),
    [products, setProducts] = useState<Product[]>([]),
    [stocks, setStocks] = useState<Stock[]>([]),
    [error, setError] = useState('');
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
    try {
      await api(path, { method: 'POST', body: JSON.stringify(data) });
      reset();
      await load();
    } catch (x) {
      setError(x instanceof Error ? x.message : 'No fue posible guardar');
    }
  };
  const setQty = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api('/inventory', { method: 'PUT', body: JSON.stringify(stock) });
      await load();
    } catch (x) {
      setError(x instanceof Error ? x.message : 'No fue posible actualizar inventario');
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
    });
  };
  const startProductEdit = (x: Product) => {
    setEditing({ kind: 'product', id: x._id });
    setPartyEdit(null);
    setProductEdit({
      sku: x.sku,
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
    if (!editing || editing.kind === 'product' || !partyEdit) return;
    try {
      await api(`/${editing.kind === 'customer' ? 'customers' : 'suppliers'}/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(partyEdit),
      });
      cancelEdit();
      await load();
    } catch (x) {
      setError(x instanceof Error ? x.message : 'No fue posible actualizar');
    }
  };
  const saveProduct = async () => {
    if (!editing || editing.kind !== 'product' || !productEdit) return;
    try {
      await api(`/products/${editing.id}`, { method: 'PATCH', body: JSON.stringify(productEdit) });
      cancelEdit();
      await load();
    } catch (x) {
      setError(x instanceof Error ? x.message : 'No fue posible actualizar producto');
    }
  };
  const companyOptions = companies.map((c) => (
    <option key={c._id} value={c._id}>
      {c.name}
    </option>
  ));
  const partyList = (kind: 'customer' | 'supplier', items: Party[]) => (
    <div className="data-list">
      {items.map((x) => (
        <article key={x._id}>
          {editing?.kind === kind && editing.id === x._id && partyEdit ? (
            <div className="admin-form">
              <input
                value={partyEdit.name}
                onChange={(e) => setPartyEdit({ ...partyEdit, name: e.target.value })}
              />
              <input
                type="email"
                value={partyEdit.email}
                onChange={(e) => setPartyEdit({ ...partyEdit, email: e.target.value })}
              />
              <input
                value={partyEdit.phone}
                onChange={(e) => setPartyEdit({ ...partyEdit, phone: e.target.value })}
              />
              <input
                placeholder="RFC / Identificador fiscal"
                value={partyEdit.taxId}
                onChange={(e) => setPartyEdit({ ...partyEdit, taxId: e.target.value })}
              />
              <input
                placeholder="Dirección"
                value={partyEdit.address}
                onChange={(e) => setPartyEdit({ ...partyEdit, address: e.target.value })}
              />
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
                <strong>{x.name}</strong>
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
  return (
    <section>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Fase 3</span>
          <h1>Operaciones maestras</h1>
          <p>Clientes, proveedores, productos e inventario centralizados por empresa.</p>
        </div>
      </div>
      {error && <p className="form-error">{error}</p>}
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
            <input
              placeholder="Nombre"
              value={customer.name}
              onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
              required
            />
            <input
              placeholder="Correo"
              value={customer.email}
              onChange={(e) => setCustomer({ ...customer, email: e.target.value })}
            />
            <input
              placeholder="Teléfono"
              value={customer.phone}
              onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
            />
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
            <input
              placeholder="Nombre"
              value={supplier.name}
              onChange={(e) => setSupplier({ ...supplier, name: e.target.value })}
              required
            />
            <input
              placeholder="Correo"
              value={supplier.email}
              onChange={(e) => setSupplier({ ...supplier, email: e.target.value })}
            />
            <input
              placeholder="Teléfono"
              value={supplier.phone}
              onChange={(e) => setSupplier({ ...supplier, phone: e.target.value })}
            />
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
            <input
              placeholder="Nombre"
              value={product.name}
              onChange={(e) => setProduct({ ...product, name: e.target.value })}
              required
            />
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
                        value={productEdit.sku}
                        onChange={(e) => setProductEdit({ ...productEdit, sku: e.target.value })}
                      />
                      <input
                        value={productEdit.name}
                        onChange={(e) => setProductEdit({ ...productEdit, name: e.target.value })}
                      />
                      <input
                        value={productEdit.category}
                        onChange={(e) =>
                          setProductEdit({ ...productEdit, category: e.target.value })
                        }
                      />
                      <div className="form-row">
                        <input
                          type="number"
                          min="0"
                          value={productEdit.cost}
                          onChange={(e) =>
                            setProductEdit({ ...productEdit, cost: Number(e.target.value) })
                          }
                        />
                        <input
                          type="number"
                          min="0"
                          value={productEdit.price}
                          onChange={(e) =>
                            setProductEdit({ ...productEdit, price: Number(e.target.value) })
                          }
                        />
                        <input
                          type="number"
                          min="0"
                          value={productEdit.minStock}
                          onChange={(e) =>
                            setProductEdit({ ...productEdit, minStock: Number(e.target.value) })
                          }
                        />
                      </div>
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
                        <strong>{x.name}</strong>
                        <span>
                          {x.sku} · ${x.price.toFixed(2)}
                        </span>
                      </div>
                      {can('products.update') && (
                        <button type="button" onClick={() => startProductEdit(x)}>
                          Editar
                        </button>
                      )}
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
    </section>
  );
};
