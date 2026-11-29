import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Photo } from '../components/PhotoManager';
import { useWorkspace } from '../auth/WorkspaceContext';
import {
  Alert,
  ColorDot,
  Dialog,
  Empty,
  Icon,
  Loading,
  NoAccess,
  SearchInput,
  dateTime,
  errorText,
  folio,
  money,
  useDebounced,
  useToast, plural
} from '../components/ui';

export type StockItem = {
  productId: string;
  variantId?: string;
  sku: string;
  label: string;
  barcode?: string | null;
  productName?: string | null;
  brand?: string;
  model?: string;
  category?: string;
  imageUrl?: string | null;
  /** Si la foto mostrada es de otro color (no existe foto del color de la variante). */
  imageOtherColor?: string | null;
  size?: string;
  sizeSystem?: string;
  color?: string;
  price: number;
  cost?: number;
  quantity: number;
  minStock: number;
  isActive: boolean;
};
type Group = {
  key: string;
  productId: string;
  name: string;
  brand: string;
  model: string;
  category: string;
  imageUrl: string | null;
  items: StockItem[];
  stock: number;
  minPrice: number;
  maxPrice: number;
  legacy: boolean;
};
type Line = { item: StockItem; quantity: number };
type SaleDoc = {
  _id: string;
  createdAt: string;
  total: number;
  discount?: number;
  paymentMethod?: string;
  items: Array<{ sku?: string; label?: string; quantity: number; unitPrice?: number; subtotal: number }>;
};
type Availability = {
  branches: Array<{ _id: string; name: string }>;
  variants: Array<{ variantId: string; size: string; color: string; byBranch: Record<string, number> }>;
};

const identity = (i: StockItem) => (i.variantId ? 'v:' + i.variantId : 'p:' + i.productId);
const sizeOrder = (a?: string, b?: string) => {
  const na = Number(a),
    nb = Number(b);
  return Number.isFinite(na) && Number.isFinite(nb) ? na - nb : String(a).localeCompare(String(b));
};
/** Lee todas las páginas de existencias de una sucursal (la API limita a 100 filas por página). */
export const fetchAllBalances = async <T,>(
  api: <R>(path: string) => Promise<R>,
  params: Record<string, string>,
  maxPages = 30,
): Promise<{ items: T[]; total: number }> => {
  const items: T[] = [];
  let total = 0;
  for (let page = 1; page <= maxPages; page++) {
    const data = await api<{ items: T[]; total: number }>('/stock/balances?' + new URLSearchParams({ ...params, page: String(page), limit: '100' }));
    items.push(...data.items);
    total = data.total;
    if (items.length >= total || !data.items.length) break;
  }
  return { items, total };
};
export const groupByModel = (items: StockItem[]): Group[] => {
  const map = new Map<string, Group>();
  for (const item of items) {
    const legacy = !item.variantId;
    const key = legacy ? 'p:' + item.productId : item.productId;
    const g =
      map.get(key) ??
      ({
        key,
        productId: item.productId,
        name: item.productName ?? item.label,
        brand: item.brand ?? '',
        model: item.model ?? '',
        category: item.category ?? '',
        imageUrl: item.imageUrl ?? null,
        items: [],
        stock: 0,
        minPrice: Infinity,
        maxPrice: 0,
        legacy,
      } as Group);
    g.items.push(item);
    g.imageUrl ??= item.imageUrl ?? null;
    g.stock += Math.max(0, item.quantity);
    g.minPrice = Math.min(g.minPrice, item.price);
    g.maxPrice = Math.max(g.maxPrice, item.price);
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
};
const paymentLabels: Record<string, string> = { cash: 'Efectivo', card: 'Tarjeta', transfer: 'Transferencia' };

export const PosPage = () => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const toast = useToast();
  const canSell = ws.can('sales.create');
  const [branch, setBranch] = useState(ws.branchId);
  useEffect(() => {
    if (ws.branchId) setBranch(ws.branchId);
    else if (ws.branches.length === 1) setBranch(ws.branches[0]!._id);
  }, [ws.branchId, ws.branches]);

  const [q, setQ] = useState('');
  const query = useDebounced(q, 200);
  const [category, setCategory] = useState('');
  const [items, setItems] = useState<StockItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [color, setColor] = useState('');
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [cart, setCart] = useState<Line[]>([]);
  const [customer, setCustomer] = useState('');
  const [discount, setDiscount] = useState('');
  const [method, setMethod] = useState('cash');
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<SaleDoc | null>(null);
  const [receiptCustomer, setReceiptCustomer] = useState('');
  const [newCustomer, setNewCustomer] = useState(false);
  const [showCart, setShowCart] = useState(false);
  const key = useRef<{ payload: string; key: string } | null>(null);
  const generation = useRef(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const cartRef = useRef<HTMLElement>(null);
  // La barra flotante del carrito solo aparece si el carrito no está a la vista (teléfono).
  const [cartInView, setCartInView] = useState(false);
  useEffect(() => {
    const el = cartRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setCartInView(Boolean(entry?.isIntersecting)), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const load = useCallback(async () => {
    const current = ++generation.current;
    if (!ws.companyId || !branch) {
      setItems([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await fetchAllBalances<StockItem>(api, { companyId: ws.companyId, branchId: branch, q: query });
      if (current !== generation.current) return;
      setItems(data.items.filter((i) => i.isActive));
      setTotal(data.items.length >= data.total ? 0 : data.total); // 0 = catálogo completo cargado
    } catch (e) {
      if (current === generation.current) setError(errorText(e, 'No se pudo cargar el catálogo de la sucursal.'));
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [api, ws.companyId, branch, query]);
  useEffect(() => {
    if (canSell) void load();
  }, [load, canSell]);
  // Cambiar de sucursal invalida el carrito (las existencias son por sucursal).
  const lastBranch = useRef(branch);
  useEffect(() => {
    if (lastBranch.current !== branch) {
      setCart([]);
      setReceipt(null);
      setSelected(null);
      key.current = null;
      lastBranch.current = branch;
    }
  }, [branch]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const groups = useMemo(() => groupByModel(items), [items]);
  const categories = useMemo(() => [...new Set(groups.map((g) => g.category).filter(Boolean))].sort(), [groups]);
  const visible = groups.filter((g) => !category || g.category === category);
  const group = groups.find((g) => g.key === selected) ?? null;
  const colors = group ? [...new Set(group.items.map((i) => i.color ?? ''))] : [];
  const activeColor = color && colors.includes(color) ? color : colors[0] ?? '';
  const sizes = group ? group.items.filter((i) => (i.color ?? '') === activeColor).sort((a, b) => sizeOrder(a.size, b.size)) : [];

  useEffect(() => {
    setAvailability(null);
    if (!group || group.legacy || !ws.companyId) return;
    let active = true;
    api<Availability>('/stock/availability?' + new URLSearchParams({ companyId: ws.companyId, productId: group.productId }))
      .then((d) => active && setAvailability(d))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api, group?.productId, group?.legacy, ws.companyId, group]);

  const inCart = (item: StockItem) => cart.find((l) => identity(l.item) === identity(item))?.quantity ?? 0;
  const add = (item: StockItem) => {
    if (item.quantity - inCart(item) < 1) {
      toast('No hay más existencias de ' + item.sku + ' en esta sucursal.', 'error');
      return;
    }
    setReceipt(null);
    setCart((lines) => {
      const found = lines.find((l) => identity(l.item) === identity(item));
      return found
        ? lines.map((l) => (l === found ? { ...l, quantity: l.quantity + 1 } : l))
        : [...lines, { item, quantity: 1 }];
    });
  };
  const setQty = (index: number, quantity: number) =>
    setCart((old) => old.map((l, i) => (i === index ? { ...l, quantity } : l)));

  const gross = cart.reduce((s, l) => s + Math.round(l.item.price * 100) * l.quantity, 0);
  const discountCents = Math.round(Number(discount || 0) * 100);
  const net = Math.max(0, gross - discountCents) / 100;
  const units = cart.reduce((s, l) => s + l.quantity, 0);
  const discountInvalid = discountCents < 0 || discountCents > gross;
  const overStock = cart.some((l) => l.quantity > l.item.quantity || l.quantity < 1);

  const operationKey = (payload: object) => {
    const serialized = JSON.stringify(payload);
    if (key.current?.payload !== serialized) key.current = { payload: serialized, key: crypto.randomUUID() };
    return key.current.key;
  };
  const checkout = async (event?: FormEvent) => {
    event?.preventDefault();
    if (saving || !cart.length || discountInvalid || overStock) return;
    const payload = {
      companyId: ws.companyId,
      branchId: branch,
      customerId: customer,
      discount: Number(discount || 0),
      paymentMethod: method,
      items: cart.map((l) => ({
        ...(l.item.variantId ? { variantId: l.item.variantId } : { productId: l.item.productId }),
        quantity: l.quantity,
      })),
    };
    setSaving(true);
    setError('');
    try {
      const doc = await api<SaleDoc>('/sales', {
        method: 'POST',
        body: JSON.stringify({ ...payload, idempotencyKey: operationKey(payload) }),
      });
      setReceiptCustomer(ws.customers.find((c) => c._id === customer)?.name ?? '');
      setReceipt(doc);
      setCart([]);
      setDiscount('');
      setCustomer('');
      key.current = null;
      toast('Venta #' + folio(doc._id) + ' registrada por ' + money(doc.total));
      await load();
    } catch (e) {
      setError(errorText(e, 'No se pudo registrar la venta.'));
    } finally {
      setSaving(false);
    }
  };

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const term = q.trim().toLocaleLowerCase();
    if (!term) return;
    // Lectura de código de barras o SKU exacto: se agrega directamente.
    const exact = items.find(
      (i) => i.sku.toLocaleLowerCase() === term || (i.barcode ?? '').toLocaleLowerCase() === term,
    );
    if (exact) {
      e.preventDefault();
      add(exact);
      setQ('');
      return;
    }
    if (visible.length === 1) setSelected(visible[0]!.key);
  };

  if (!canSell) return <NoAccess title="Vender" />;

  const branchName = ws.branches.find((b) => b._id === branch)?.name ?? '';
  if (!branch)
    return (
      <div className="page">
        <div className="page-head">
          <div className="page-head__title">
            <h1>Vender</h1>
            <p>Elige la sucursal donde estás atendiendo. Se recordará para tus próximas ventas.</p>
          </div>
        </div>
        <div className="card card--pad" style={{ maxWidth: 560 }}>
          {!ws.ready ? (
            <Loading />
          ) : ws.branches.length ? (
            <div className="model-grid" role="group" aria-label="Sucursal">
              {ws.branches.map((b) => (
                <button
                  key={b._id}
                  className="model-tile"
                  onClick={() => {
                    ws.setBranchId(b._id);
                    setBranch(b._id);
                  }}
                >
                  <span className="thumb">
                    <Icon name="store" />
                  </span>
                  <span className="model-tile__main">
                    <span className="model-tile__name">{b.name}</span>
                    {b.code && <span className="model-tile__meta">{b.code}</span>}
                  </span>
                  <Icon name="chevronRight" />
                </button>
              ))}
            </div>
          ) : (
            <Empty icon="pin" title="No hay sucursales disponibles">
              Un administrador debe crear una sucursal antes de vender.
            </Empty>
          )}
        </div>
      </div>
    );

  return (
    <div className="pos">
      <section className="pos__catalog" aria-label="Artículos de la sucursal">
        <div className="page-head">
          <div className="page-head__title">
            <h1>Vender</h1>
            <p>
              {ws.branches.length <= 1 && <>Sucursal <strong className="text-2">{branchName}</strong></>}
              {ws.branches.length > 1 && (
                <>
                  Vendiendo en{' '}
                  <label>
                    <span className="sr-only">Sucursal</span>
                    <select
                      aria-label="Sucursal"
                      value={branch}
                      onChange={(e) => {
                        ws.setBranchId(e.target.value);
                        setBranch(e.target.value);
                      }}
                      style={{ display: 'inline-block', width: 'auto', height: 26, fontSize: 12 }}
                    >
                      {ws.branches.map((b) => (
                        <option key={b._id} value={b._id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
            </p>
          </div>
          {ws.can('sales.read') && (
            <Link to="/sales" className="btn btn--ghost btn--sm">
              <Icon name="history" /> Ventas del día
            </Link>
          )}
        </div>
        <div className="toolbar">
          <SearchInput
            inputRef={searchRef}
            value={q}
            onChange={setQ}
            onKeyDown={onSearchKey}
            autoFocus
            label="Buscar modelo, marca, SKU o código de barras"
            placeholder="Buscar modelo, marca, SKU o escanear código…"
            shortcut="/"
          />
        </div>
        {categories.length > 1 && (
          <div className="chips" role="group" aria-label="Categorías">
            <button className="chip" aria-pressed={!category} onClick={() => setCategory('')}>
              Todas
            </button>
            {categories.map((c) => (
              <button key={c} className="chip" aria-pressed={category === c} onClick={() => setCategory(category === c ? '' : c)}>
                {c}
              </button>
            ))}
          </div>
        )}
        {error && (
          <Alert tone="error" action={<button className="btn btn--sm" onClick={() => void load()}>Reintentar</button>}>
            {error}
          </Alert>
        )}
        {group && (
          <section className="card" aria-label={'Tallas de ' + group.name}>
            <div className="card__head">
              <div className="row" style={{ minWidth: 0 }}>
                {(() => {
                  const shown = color ? group.items.find((i) => i.color === color && i.imageUrl) : undefined;
                  return (
                    <div className="photo-with-note">
                      <Photo className="thumb thumb--xl" lazy={false} alt={group.name + (color ? ' · ' + color : '')} src={shown?.imageUrl ?? group.imageUrl} />
                      {shown?.imageOtherColor && <span className="photo-note">Foto de otro color: {shown.imageOtherColor}</span>}
                    </div>
                  );
                })()}
                <div style={{ minWidth: 0 }}>
                  <h2 className="truncate">{group.name}</h2>
                  <div className="muted small">
                    {[group.brand, group.model, group.category].filter(Boolean).join(' · ')}
                  </div>
                  <div className="strong" style={{ marginTop: 2 }}>
                    {money(group.minPrice)}
                    {group.maxPrice !== group.minPrice && ' – ' + money(group.maxPrice)}
                  </div>
                </div>
              </div>
              <button className="btn btn--ghost btn--icon btn--sm" onClick={() => setSelected(null)} aria-label="Cerrar selección de tallas">
                <Icon name="x" />
              </button>
            </div>
            <div className="card__body stack">
              {group.legacy ? (
                <button className="btn btn--primary" onClick={() => add(group.items[0]!)} aria-label={'Agregar ' + group.items[0]!.sku}>
                  <Icon name="plus" /> Agregar al carrito
                </button>
              ) : (
                <>
                  {colors.length > 0 && (
                    <div className="chips" role="group" aria-label="Color">
                      {colors.map((c) => {
                        const left = group.items.filter((i) => i.color === c).reduce((s, i) => s + Math.max(0, i.quantity), 0);
                        return (
                          <button key={c} className="chip" aria-pressed={c === activeColor} onClick={() => setColor(c)}>
                            <ColorDot color={c} /> {c} <span className="muted">({left})</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div>
                    <div className="row row--between" style={{ marginBottom: 6 }}>
                      <span className="small strong text-2">Talla ({sizes[0]?.sizeSystem ?? 'MX'}) · pares disponibles</span>
                      <span className="small muted">Toca una talla para agregarla</span>
                    </div>
                    <div className="size-grid">
                      {sizes.map((i) => {
                        const left = i.quantity - inCart(i);
                        return (
                          <button
                            key={identity(i)}
                            className={'size-btn' + (left > 0 && left <= i.minStock ? ' size-btn--low' : '')}
                            disabled={left < 1}
                            onClick={() => add(i)}
                            aria-label={'Agregar ' + i.sku}
                            title={left < 1 ? 'Agotado en esta sucursal' : left + ' disponibles · ' + i.sku}
                          >
                            {i.size}
                            <small>{left < 1 ? 'Agotado' : left + ' disp.'}</small>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {availability && availability.branches.length > 1 && (
                    <details>
                      <summary className="small strong text-2" style={{ cursor: 'pointer' }}>
                        Existencias en otras sucursales ({activeColor})
                      </summary>
                      <div className="table-wrap" style={{ marginTop: 8 }}>
                        <table className="matrix">
                          <thead>
                            <tr>
                              <th scope="col">Sucursal</th>
                              {sizes.map((s) => (
                                <th scope="col" key={s.sku}>
                                  {s.size}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {availability.branches.map((b) => (
                              <tr key={b._id}>
                                <th scope="row">
                                  {b.name}
                                  {b._id === branch && <span className="muted"> (aquí)</span>}
                                </th>
                                {sizes.map((s) => {
                                  const n = availability.variants.find((v) => v.variantId === s.variantId)?.byBranch[b._id] ?? 0;
                                  return (
                                    <td key={s.sku} className={n <= 0 ? 'cell-na' : 'cell-ok'}>
                                      {n}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </details>
                  )}
                </>
              )}
            </div>
          </section>
        )}
        {loading && !items.length ? (
          <Loading label="Cargando artículos de la sucursal…" />
        ) : visible.length ? (
          <>
            <div className="model-grid">
              {visible.map((g) => (
                <button
                  key={g.key}
                  className={'model-tile' + (g.stock <= 0 ? ' model-tile--out' : '')}
                  aria-pressed={selected === g.key}
                  aria-label={g.legacy ? 'Agregar ' + g.items[0]!.sku : undefined}
                  onClick={() => {
                    if (g.legacy) add(g.items[0]!);
                    else {
                      setSelected(g.key);
                      setColor('');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                >
                  <Photo src={g.imageUrl} className="thumb thumb--tile" />
                  <span className="model-tile__main">
                    <span className="model-tile__name">{g.name}</span>
                    <span className="model-tile__meta">
                      {g.legacy ? g.items[0]!.sku : [g.brand, g.category].filter(Boolean).join(' · ') || plural(g.items.length, 'variante')}
                    </span>
                    <span className="model-tile__foot">
                      <span className="strong">{money(g.minPrice)}</span>
                      {g.stock <= 0 ? (
                        <span className="badge badge--danger">Agotado</span>
                      ) : (
                        <span className="muted">
                          {g.stock} {g.stock === 1 ? 'par' : 'pares'}
                          {!g.legacy && ' · ' + new Set(g.items.filter((i) => i.quantity > 0).map((i) => i.size)).size + ' tallas'}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            {total > 0 && (
              <p className="muted small">Se muestran {items.length} de {total} artículos. Escribe para encontrar un modelo específico.</p>
            )}
          </>
        ) : (
          <div className="card">
            <Empty icon="search" title={q ? 'Sin coincidencias para “' + q + '”' : 'No hay artículos en esta sucursal'}>
              {q ? 'Revisa el SKU o busca por marca o modelo.' : 'Registra calzado en el catálogo y recibe mercancía para empezar a vender.'}
            </Empty>
          </div>
        )}
      </section>

      <aside className="card pos__cart" ref={cartRef} aria-label="Carrito de venta" id="pos-cart">
        <div className="card__head">
          <h2>{receipt ? 'Venta registrada' : 'Carrito de venta'}</h2>
          {cart.length > 0 && !receipt && (
            <button className="btn btn--ghost btn--sm" onClick={() => setCart([])} disabled={saving}>
              Vaciar
            </button>
          )}
        </div>
        {receipt ? (
          <div className="card__body">
            <Receipt doc={receipt} branch={branchName} customer={receiptCustomer || undefined} />
            <div className="stack-sm" style={{ marginTop: 16 }}>
              <button
                className="btn btn--primary btn--lg btn--block"
                onClick={() => {
                  setReceipt(null);
                  searchRef.current?.focus();
                }}
                data-autofocus
              >
                <Icon name="plus" /> Nueva venta
              </button>
              <button className="btn btn--block" onClick={() => window.print()}>
                <Icon name="printer" /> Imprimir comprobante
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void checkout(e)} style={{ display: 'contents' }}>
            <div className="card__body">
              {!cart.length ? (
                <Empty compact icon="cart" title="El carrito está vacío">
                  Elige un modelo y toca una talla, o escanea un código.
                </Empty>
              ) : (
                <div>
                  {cart.map((line, index) => (
                    <div className="cart-line" key={identity(line.item)}>
                      <div style={{ minWidth: 0 }}>
                        <div className="cart-line__name truncate">{line.item.productName ?? line.item.label}</div>
                        <div className="cart-line__meta">
                          {line.item.variantId ? (
                            <>
                              Talla {line.item.size} · {line.item.color} ·{' '}
                            </>
                          ) : null}
                          <span className="mono">{line.item.sku}</span>
                        </div>
                      </div>
                      <div className="cart-line__total">{money(line.item.price * line.quantity)}</div>
                      <div className="row">
                        <span className="qty">
                          <button
                            type="button"
                            aria-label={'Restar uno ' + line.item.sku}
                            disabled={saving || line.quantity <= 1}
                            onClick={() => setQty(index, line.quantity - 1)}
                          >
                            −
                          </button>
                          <input
                            aria-label={'Cantidad ' + line.item.sku}
                            type="number"
                            min={1}
                            max={line.item.quantity}
                            step={1}
                            required
                            disabled={saving}
                            value={line.quantity}
                            onChange={(e) => setQty(index, Number(e.target.value))}
                          />
                          <button
                            type="button"
                            aria-label={'Sumar uno ' + line.item.sku}
                            disabled={saving || line.quantity >= line.item.quantity}
                            onClick={() => setQty(index, line.quantity + 1)}
                          >
                            +
                          </button>
                        </span>
                        <span className="muted small">× {money(line.item.price)}</span>
                      </div>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        style={{ justifySelf: 'end' }}
                        disabled={saving}
                        onClick={() => setCart((old) => old.filter((_, i) => i !== index))}
                        aria-label={'Quitar ' + line.item.sku}
                      >
                        Quitar
                      </button>
                      {line.quantity > line.item.quantity && (
                        <span className="small" style={{ gridColumn: '1/-1', color: 'var(--danger)' }}>
                          Solo hay {line.item.quantity} disponibles.
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="card__foot" style={{ display: 'grid', gap: 10, justifyContent: 'stretch' }}>
              <div className="field">
                <span className="row row--between">
                  <label htmlFor="pos-customer">Cliente</label>
                  {ws.can('customers.create') && (
                    <button type="button" className="btn btn--link small" onClick={() => setNewCustomer(true)}>
                      + Nuevo cliente
                    </button>
                  )}
                </span>
                <select id="pos-customer" disabled={saving} value={customer} onChange={(e) => setCustomer(e.target.value)}>
                  <option value="">Público general</option>
                  {ws.customers.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                Forma de pago
                <div className="pay-methods" role="group" aria-label="Método de pago">
                  {(['cash', 'card', 'transfer'] as const).map((m) => (
                    <button type="button" key={m} aria-pressed={method === m} onClick={() => setMethod(m)} disabled={saving}>
                      <Icon name={m === 'cash' ? 'cash' : m === 'card' ? 'card' : 'bank'} />
                      {paymentLabels[m]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="totals">
                <div className="totals__row">
                  <span>Subtotal · {units} {units === 1 ? 'par' : 'pares'}</span>
                  <span>{money(gross / 100)}</span>
                </div>
                <div className="totals__row" style={{ alignItems: 'center' }}>
                  <label htmlFor="pos-discount">Descuento total</label>
                  <span className="input-with-icon" style={{ width: 120 }}>
                    <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }}>$</span>
                    <input
                      id="pos-discount"
                      type="number"
                      min={0}
                      max={gross / 100}
                      step="0.01"
                      inputMode="decimal"
                      placeholder="0.00"
                      disabled={saving || !cart.length}
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                      style={{ height: 30, textAlign: 'right', paddingLeft: 22 }}
                    />
                  </span>
                </div>
                {discountInvalid && <span className="small" style={{ color: 'var(--danger)' }}>El descuento no puede superar el subtotal.</span>}
                <div className="totals__row totals__grand">
                  <span>Total</span>
                  <span>{money(net)}</span>
                </div>
              </div>
              {error && <Alert tone="error">{error}</Alert>}
              <button
                type="submit"
                className="btn btn--primary btn--lg btn--block"
                disabled={saving || !cart.length || loading || discountInvalid || overStock}
              >
                {saving ? 'Registrando…' : 'Cobrar venta'}
                {!saving && cart.length > 0 && <span style={{ opacity: 0.85 }}>· {money(net)}</span>}
              </button>
              <p className="muted small" style={{ textAlign: 'center' }}>
                El servidor confirma precio y existencias al cobrar. No procesa cargos bancarios.
              </p>
            </div>
          </form>
        )}
      </aside>

      {cart.length > 0 && !receipt && !showCart && !cartInView && (
        <div className="mobile-cart-bar">
          <span>
            {units} {units === 1 ? 'par' : 'pares'} · {money(net)}
          </span>
          <button
            className="btn btn--primary btn--sm"
            onClick={() => {
              setShowCart(true);
              cartRef.current?.scrollIntoView({ behavior: 'smooth' });
              window.setTimeout(() => setShowCart(false), 1500);
            }}
          >
            Ver carrito <Icon name="arrowDown" />
          </button>
        </div>
      )}

      {newCustomer && (
        <QuickCustomer
          onClose={() => setNewCustomer(false)}
          onCreated={async (id) => {
            await ws.reload();
            setCustomer(id);
            setNewCustomer(false);
          }}
        />
      )}
    </div>
  );
};

export const Receipt = ({ doc, branch, customer }: { doc: SaleDoc; branch?: string; customer?: string }) => {
  const gross = doc.items.reduce((s, l) => s + l.subtotal, 0);
  return (
    <div className="receipt" aria-label="Comprobante administrativo">
      <div className="receipt__head">
        <span className="success-mark">
          <Icon name="check" className="icon--lg" />
        </span>
        <strong role="status">Venta registrada con inventario y finanzas.</strong>
        <span className="muted small">
          Folio <span className="mono">#{folio(doc._id)}</span> · {dateTime(doc.createdAt)}
        </span>
        {branch && (
          <span className="muted small">
            {branch} · Cliente: {customer ?? 'Público general'}
          </span>
        )}
      </div>
      {doc.items.map((line, i) => (
        <div className="receipt__line" key={i}>
          <span>
            {line.quantity} × {line.label ?? line.sku}
            <span className="muted small mono" style={{ display: 'block' }}>{line.sku}</span>
          </span>
          <span>{money(line.subtotal)}</span>
        </div>
      ))}
      <div className="totals" style={{ borderTop: '1px dashed var(--border-strong)', paddingTop: 8 }}>
        <div className="totals__row">
          <span>Subtotal</span>
          <span>{money(gross)}</span>
        </div>
        {(doc.discount ?? 0) > 0 && (
          <div className="totals__row">
            <span>Descuento</span>
            <span>−{money(doc.discount)}</span>
          </div>
        )}
        <div className="totals__row totals__grand">
          <span>Total</span>
          <span>{money(doc.total)}</span>
        </div>
        {doc.paymentMethod && (
          <div className="totals__row muted">
            <span>Forma de pago</span>
            <span>{paymentLabels[doc.paymentMethod] ?? doc.paymentMethod}</span>
          </div>
        )}
      </div>
      <p className="muted small">Comprobante administrativo, no fiscal. Documento: <span className="mono">{doc._id}</span></p>
    </div>
  );
};

const QuickCustomer = ({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => Promise<void> }) => {
  const { api } = useAuth();
  const ws = useWorkspace();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  return (
    <Dialog title="Nuevo cliente" onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          setError('');
          try {
            const c = await api<{ _id: string }>('/customers', {
              method: 'POST',
              body: JSON.stringify({ companyId: ws.companyId, name, phone: phone || undefined, email }),
            });
            await onCreated(c._id);
          } catch (err) {
            setError(errorText(err, 'No se pudo crear el cliente.'));
          } finally {
            setSaving(false);
          }
        }}
      >
        <label className="field">
          <span>Nombre completo<span className="field__req" aria-hidden="true" /></span>
          <input required minLength={2} maxLength={160} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="form-grid form-grid--2">
          <label className="field">
            Teléfono
            <input type="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          <label className="field">
            Correo
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar y asignar'}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
