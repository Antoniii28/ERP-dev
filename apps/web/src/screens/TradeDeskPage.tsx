import { StatusBadge } from '../components/WorkspaceFeedback';
import { Link } from 'react-router-dom';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
type Choice = { _id: string; name: string; companyId?: string };
type Item = {
  productId: string;
  variantId?: string;
  sku: string;
  label: string;
  price: number;
  cost?: number;
  quantity: number;
  isActive: boolean;
};
type Line = { item: Item; quantity: number; unitCost: number };
type Document = {
  _id: string;
  companyId: string;
  branchId: string | { _id: string; name: string };
  createdAt: string;
  status: string;
  total: number;
  discount?: number;
  refundedTotal?: number;
  paymentMethod?: string;
  items: Array<{
    productId: string;
    variantId?: string;
    sku?: string;
    label?: string;
    quantity: number;
    returnedQuantity?: number;
    unitPrice?: number;
    unitCost?: number;
    subtotal: number;
  }>;
};
type Lookups = {
  companies: Choice[];
  branches: Choice[];
  customers: Choice[];
  suppliers: Choice[];
};
const amount = (n: number) => '$ ' + n.toFixed(2);
const identity = (item: Item) => (item.variantId ? 'v:' + item.variantId : 'p:' + item.productId);
export const TradeDeskPage = ({ initialKind }: { initialKind?: 'sale' | 'purchase' }) => {
  const { api, user } = useAuth();
  const permissions = user?.roles.flatMap((r) => r.permissions) ?? [];
  const can = (p: string) => permissions.includes('*') || permissions.includes(p);
  const saleCreate = can('sales.create'),
    purchaseCreate = can('purchases.create'),
    saleRead = can('sales.read'),
    purchaseRead = can('purchases.read');
  const enabled =
    initialKind === 'purchase'
      ? purchaseCreate || purchaseRead
      : saleCreate || purchaseCreate || saleRead || purchaseRead;
  const [kind, setKind] = useState<'sale' | 'purchase'>(
    initialKind ?? (saleCreate || saleRead ? 'sale' : 'purchase'),
  );
  const [lookups, setLookups] = useState<Lookups>({
    companies: [],
    branches: [],
    customers: [],
    suppliers: [],
  });
  const [company, setCompany] = useState(user?.companyId ?? ''),
    [branch, setBranch] = useState(''),
    [party, setParty] = useState('');
  const [q, setQ] = useState(''),
    [page, setPage] = useState(1),
    [total, setTotal] = useState(0),
    [items, setItems] = useState<Item[]>([]);
  const [orderOnly, setOrderOnly] = useState(false);
  const [cart, setCart] = useState<Line[]>([]),
    [discount, setDiscount] = useState('0'),
    [method, setMethod] = useState('cash');
  const [documents, setDocuments] = useState<Document[]>([]),
    [receipt, setReceipt] = useState<Document | null>(null);
  const [error, setError] = useState(''),
    [success, setSuccess] = useState(''),
    [loading, setLoading] = useState(false),
    [saving, setSaving] = useState(false);
  const [reversal, setReversal] = useState<{ doc: Document; action: 'cancel' | 'returns' } | null>(
      null,
    ),
    [reason, setReason] = useState(''),
    [returnLine, setReturnLine] = useState(0),
    [returnQuantity, setReturnQuantity] = useState('1');
  const key = useRef<{ payload: string; key: string } | null>(null),
    generation = useRef(0);
  const create = kind === 'sale' ? saleCreate : purchaseCreate,
    read = kind === 'sale' ? saleRead : purchaseRead;
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    api<Lookups>('/operations/lookups')
      .then((data) => {
        if (active) setLookups(data);
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : 'No se pudieron cargar los catálogos');
      });
    return () => {
      active = false;
    };
  }, [api, enabled]);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setItems([]);
    setDocuments([]);
    if (!company || !branch) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const query = new URLSearchParams({
        companyId: company,
        branchId: branch,
        q,
        page: String(page),
        limit: '25',
      });
      const [stock, docs] = await Promise.all([
        create
          ? api<{ items: Item[]; total: number }>('/stock/balances?' + query)
          : Promise.resolve({ items: [], total: 0 }),
        read
          ? api<Document[]>(
              '/' + (kind === 'sale' ? 'sales' : 'purchases') + '?companyId=' + company,
            )
          : Promise.resolve([]),
      ]);
      if (current === generation.current) {
        setItems(stock.items.filter((i) => i.isActive));
        setTotal(stock.total);
        setDocuments(
          docs.filter(
            (d) => (typeof d.branchId === 'string' ? d.branchId : d.branchId?._id) === branch,
          ),
        );
      }
    } catch (e) {
      if (current === generation.current)
        setError(e instanceof Error ? e.message : 'No se pudo cargar la operación');
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [api, company, branch, q, page, kind, create, read]);
  useEffect(() => {
    if (enabled) void load();
  }, [load, enabled]);
  const reset = () => {
    setCart([]);
    setParty('');
    setDiscount('0');
    setReceipt(null);
    setReversal(null);
    key.current = null;
    setSuccess('');
    setError('');
  };
  const add = (item: Item) => {
    setCart((lines) => {
      const found = lines.find((l) => identity(l.item) === identity(item));
      return found
        ? lines.map((l) => (l === found ? { ...l, quantity: l.quantity + 1 } : l))
        : [...lines, { item, quantity: 1, unitCost: item.cost ?? 0 }];
    });
    setSuccess('');
  };
  const gross = cart.reduce(
    (sum, l) => sum + Math.round((kind === 'sale' ? l.item.price : l.unitCost) * 100) * l.quantity,
    0,
  );
  const net = (gross - (kind === 'sale' ? Math.round(Number(discount) * 100) : 0)) / 100;
  const operationKey = (payload: object) => {
    const serialized = JSON.stringify(payload);
    if (key.current?.payload !== serialized)
      key.current = { payload: serialized, key: crypto.randomUUID() };
    return key.current.key;
  };
  const checkout = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !cart.length) return;
    const payload = {
      companyId: company,
      branchId: branch,
      ...(kind === 'sale'
        ? { customerId: party, discount: Number(discount), paymentMethod: method }
        : { supplierId: party }),
      items: cart.map((l) => ({
        ...(l.item.variantId ? { variantId: l.item.variantId } : { productId: l.item.productId }),
        quantity: l.quantity,
        ...(kind === 'purchase' ? { unitCost: l.unitCost } : {}),
      })),
    };
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const doc = await api<Document>(
        kind === 'purchase' && orderOnly
          ? '/purchase-orders'
          : '/' + (kind === 'sale' ? 'sales' : 'purchases'),
        {
          method: 'POST',
          body: JSON.stringify({ ...payload, idempotencyKey: operationKey(payload) }),
        },
      );
      setReceipt(doc);
      setCart([]);
      setDiscount('0');
      key.current = null;
      setSuccess(
        kind === 'sale'
          ? 'Venta registrada con inventario y finanzas.'
          : orderOnly
            ? 'Orden creada. No se modificaron existencias ni finanzas.'
            : 'Compra recibida con inventario y finanzas.',
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar la operación');
    } finally {
      setSaving(false);
    }
  };
  const reverse = async (event: FormEvent) => {
    event.preventDefault();
    if (!reversal || saving) return;
    const payload = {
      companyId: company,
      reason,
      ...(reversal.action === 'returns'
        ? { returns: [{ line: returnLine, quantity: Number(returnQuantity) }] }
        : {}),
    };
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await api(
        '/' +
          (kind === 'sale' ? 'sales' : 'purchases') +
          '/' +
          reversal.doc._id +
          '/' +
          reversal.action,
        {
          method: 'POST',
          body: JSON.stringify({
            ...payload,
            idempotencyKey: operationKey({ id: reversal.doc._id, ...payload }),
          }),
        },
      );
      setReversal(null);
      setReason('');
      key.current = null;
      setSuccess('Operación revertida. Se registró la compensación de inventario y finanzas.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo revertir la operación');
    } finally {
      setSaving(false);
    }
  };
  if (!enabled)
    return (
      <section>
        <h1>{initialKind === 'purchase' ? 'Compras' : 'Punto de venta y compras'}</h1>
        <p>No tienes permisos para este módulo.</p>
      </section>
    );
  return (
    <div className="catalog-page trade-workspace">
      <header className="page-heading">
        <div>
          <h1>Punto de venta y compras</h1>
          <p>Carrito por talla y color, recepción inmediata y comprobantes administrativos.</p>
        </div>
      </header>
      {purchaseCreate && <Link to="/purchase-orders">Consultar órdenes y recepciones</Link>}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="form-success">
          {success}
        </p>
      )}
      <section className="panel">
        <div className="form-grid">
          <label>
            Tipo de operación
            <select
              disabled={saving}
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as 'sale' | 'purchase');
                setPage(1);
                reset();
              }}
            >
              {(saleCreate || saleRead) && <option value="sale">Venta</option>}
              {(purchaseCreate || purchaseRead) && (
                <option value="purchase">Compra recibida</option>
              )}
            </select>
          </label>
          <label>
            Empresa
            <select
              disabled={saving}
              value={company}
              onChange={(e) => {
                setCompany(e.target.value);
                setBranch('');
                setPage(1);
                reset();
              }}
            >
              <option value="">Selecciona empresa</option>
              {lookups.companies.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sucursal
            <select
              disabled={saving || !company}
              value={branch}
              onChange={(e) => {
                setBranch(e.target.value);
                setPage(1);
                reset();
              }}
            >
              <option value="">Selecciona sucursal</option>
              {lookups.branches
                .filter((b) => b.companyId === company)
                .map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
      </section>
      {loading && <p role="status">Cargando artículos y documentos…</p>}
      {create && branch && (
        <>
          <section className="panel trade-products">
            <h2>Elegir artículos</h2>
            <label>
              Buscar SKU, código, talla o color
              <input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <div
              className="catalog-table-wrap"
              role="region"
              aria-label="Artículos disponibles"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Artículo</th>
                    <th>Existencia</th>
                    <th>Precio</th>
                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={identity(item)}>
                      <td>{item.sku}</td>
                      <td>{item.label}</td>
                      <td>{item.quantity}</td>
                      <td>{amount(kind === 'sale' ? item.price : (item.cost ?? 0))}</td>
                      <td>
                        <button
                          disabled={saving || (kind === 'sale' && item.quantity < 1)}
                          onClick={() => add(item)}
                        >
                          Agregar {item.sku}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button disabled={loading || page <= 1} onClick={() => setPage((p) => p - 1)}>
              Anterior
            </button>
            <span> Página {page} </span>
            <button disabled={loading || page * 25 >= total} onClick={() => setPage((p) => p + 1)}>
              Siguiente
            </button>
          </section>
          <section className="panel trade-cart">
            <h2>
              {kind === 'sale'
                ? 'Carrito de venta'
                : orderOnly
                  ? 'Orden de compra'
                  : 'Recepción de compra'}
            </h2>
            {kind === 'purchase' && (
              <label>
                Modalidad de compra
                <select
                  value={orderOnly ? 'order' : 'received'}
                  disabled={saving}
                  onChange={(e) => {
                    setOrderOnly(e.target.value === 'order');
                    key.current = null;
                  }}
                >
                  <option value="received">Mercancía recibida</option>
                  <option value="order">Orden sin recibir</option>
                </select>
              </label>
            )}
            <form onSubmit={(e) => void checkout(e)}>
              <div className="catalog-table-wrap" role="region" aria-label="Carrito" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th>Artículo</th>
                      <th>Cantidad</th>
                      <th>{kind === 'sale' ? 'Precio' : 'Costo unitario'}</th>
                      <th>Importe</th>
                      <th>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cart.map((line, index) => (
                      <tr key={identity(line.item)}>
                        <td>
                          {line.item.sku} · {line.item.label}
                        </td>
                        <td>
                          <input
                            aria-label={'Cantidad ' + line.item.sku}
                            type="number"
                            required
                            min="1"
                            max="1000000"
                            step="1"
                            disabled={saving}
                            value={line.quantity}
                            onChange={(e) =>
                              setCart((old) =>
                                old.map((l, i) =>
                                  i === index ? { ...l, quantity: Number(e.target.value) } : l,
                                ),
                              )
                            }
                          />
                        </td>
                        <td>
                          {kind === 'sale' ? (
                            amount(line.item.price)
                          ) : (
                            <input
                              aria-label={'Costo ' + line.item.sku}
                              type="number"
                              required
                              min="0"
                              max="1000000000"
                              step="0.01"
                              disabled={saving}
                              value={line.unitCost}
                              onChange={(e) =>
                                setCart((old) =>
                                  old.map((l, i) =>
                                    i === index ? { ...l, unitCost: Number(e.target.value) } : l,
                                  ),
                                )
                              }
                            />
                          )}
                        </td>
                        <td>
                          {amount(
                            (kind === 'sale' ? line.item.price : line.unitCost) * line.quantity,
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => setCart((old) => old.filter((_, i) => i !== index))}
                          >
                            Quitar {line.item.sku}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!cart.length && <p>Agrega artículos para iniciar la operación.</p>}
              <div className="form-grid">
                <label>
                  {kind === 'sale' ? 'Cliente opcional' : 'Proveedor opcional'}
                  <select
                    disabled={saving}
                    value={party}
                    onChange={(e) => setParty(e.target.value)}
                  >
                    <option value="">Público general / sin asignar</option>
                    {(kind === 'sale' ? lookups.customers : lookups.suppliers)
                      .filter((p) => p.companyId === company)
                      .map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
                {kind === 'sale' && (
                  <>
                    <label>
                      Descuento total
                      <input
                        disabled={saving}
                        value={discount}
                        required
                        type="number"
                        min="0"
                        max={gross / 100}
                        step="0.01"
                        onChange={(e) => setDiscount(e.target.value)}
                      />
                    </label>
                    <label>
                      Método de pago
                      <select
                        disabled={saving}
                        value={method}
                        onChange={(e) => setMethod(e.target.value)}
                      >
                        <option value="cash">Efectivo</option>
                        <option value="card">Tarjeta</option>
                        <option value="transfer">Transferencia</option>
                      </select>
                    </label>
                  </>
                )}
              </div>
              <p>
                Total estimado: <strong>{amount(net)}</strong>. El servidor confirma precios,
                permisos y disponibilidad al guardar.
              </p>
              {kind === 'purchase' && (
                <p>
                  {orderOnly
                    ? 'La orden no registra existencias ni egresos hasta confirmar una recepción.'
                    : 'Esta operación registra mercancía ya recibida y su egreso completo.'}
                </p>
              )}
              <button type="submit" disabled={saving || !cart.length || loading}>
                {saving
                  ? 'Registrando…'
                  : kind === 'sale'
                    ? 'Cobrar venta'
                    : orderOnly
                      ? 'Crear orden'
                      : 'Registrar recepción'}
              </button>
            </form>
          </section>
        </>
      )}
      {receipt && (
        <section className="panel trade-receipt">
          <h2>Comprobante administrativo</h2>
          <p>JAFORA ERP · {receipt._id}</p>
          <p>{new Date(receipt.createdAt).toLocaleString('es-MX')}</p>
          {receipt.items.map((line, index) => (
            <p key={index}>
              {line.quantity} × {line.sku} · {line.label} — {amount(line.subtotal)}
            </p>
          ))}
          <p>Descuento: {amount(receipt.discount ?? 0)}</p>
          <strong>Total: {amount(receipt.total)}</strong>
          <p>
            No es un comprobante fiscal. El método de pago registra la operación; no procesa cargos
            bancarios.
          </p>
        </section>
      )}
      {read && (
        <section className="panel">
          <h2>{kind === 'sale' ? 'Historial de ventas' : 'Historial de compras recibidas'}</h2>
          <div
            className="catalog-table-wrap"
            role="region"
            aria-label="Historial comercial"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th>Documento</th>
                  <th>Fecha</th>
                  <th>Importe</th>
                  <th>Reembolsado</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => (
                  <tr key={doc._id}>
                    <td>{doc._id}</td>
                    <td>{new Date(doc.createdAt).toLocaleString('es-MX')}</td>
                    <td>{amount(doc.total)}</td>
                    <td>{amount(doc.refundedTotal ?? 0)}</td>
                    <td>
                      <StatusBadge status={doc.status} />
                    </td>
                    <td>
                      <button disabled={saving} onClick={() => setReceipt(doc)}>
                        Ver {doc._id}
                      </button>
                      {doc.status !== 'cancelled' &&
                        can(kind === 'sale' ? 'sales.cancel' : 'purchases.cancel') && (
                          <button
                            disabled={saving}
                            onClick={() => {
                              setReversal({ doc, action: 'cancel' });
                              setReason('');
                            }}
                          >
                            Cancelar {doc._id}
                          </button>
                        )}
                      {doc.status !== 'cancelled' &&
                        kind === 'sale' &&
                        can('sales.return') &&
                        doc.items.some((l) => (l.returnedQuantity ?? 0) < l.quantity) && (
                          <button
                            disabled={saving}
                            onClick={() => {
                              setReversal({ doc, action: 'returns' });
                              setReason('');
                              setReturnLine(
                                doc.items.findIndex((l) => (l.returnedQuantity ?? 0) < l.quantity),
                              );
                              setReturnQuantity('1');
                            }}
                          >
                            Devolver {doc._id}
                          </button>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {reversal && (
        <section className="panel">
          <h2>{reversal.action === 'returns' ? 'Devolver artículos' : 'Cancelar documento'}</h2>
          <p>
            {reversal.doc._id}. Se conservará el original y se registrarán los movimientos
            compensatorios. La devolución de dinero debe realizarse con el cliente o proveedor.
          </p>
          <form className="form-grid" onSubmit={(e) => void reverse(e)}>
            {reversal.action === 'returns' && (
              <>
                <label>
                  Línea a devolver
                  <select
                    disabled={saving}
                    value={returnLine}
                    onChange={(e) => {
                      setReturnLine(Number(e.target.value));
                      setReturnQuantity('1');
                    }}
                  >
                    {reversal.doc.items.map((line, index) =>
                      (line.returnedQuantity ?? 0) < line.quantity ? (
                        <option key={index} value={index}>
                          {line.sku ?? 'Línea ' + index} ·{' '}
                          {line.quantity - (line.returnedQuantity ?? 0)} pendientes
                        </option>
                      ) : null,
                    )}
                  </select>
                </label>
                <label>
                  Cantidad a devolver
                  <input
                    required
                    disabled={saving}
                    type="number"
                    min="1"
                    max={
                      reversal.doc.items[returnLine]!.quantity -
                      (reversal.doc.items[returnLine]!.returnedQuantity ?? 0)
                    }
                    step="1"
                    value={returnQuantity}
                    onChange={(e) => setReturnQuantity(e.target.value)}
                  />
                </label>
              </>
            )}
            <label>
              Motivo
              <input
                disabled={saving}
                required
                minLength={3}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button type="submit" disabled={saving}>
              Confirmar {reversal.action === 'returns' ? 'devolución' : 'cancelación'}
            </button>
            <button type="button" disabled={saving} onClick={() => setReversal(null)}>
              Volver sin guardar
            </button>
          </form>
        </section>
      )}
    </div>
  );
};
