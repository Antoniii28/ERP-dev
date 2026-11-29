import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { apiGet, apiPost, operationKey } from '../lib/api';
import { Badge, Button, Chip, Empty, H1, ListRow, Loading, Muted, Notice, Search, Sheet, c, folio, money, pairs } from '../ui/kit';
import { Photo } from '../ui/photos';
import { useWorkspace } from '../ui/workspace';
import { BranchChips, groupByModel, sizeSort, type ModelGroup, type StockItem } from './CatalogScreen';

type Line = { item: StockItem; quantity: number };
type Sale = { _id: string; total: number; discount?: number; items: Array<{ sku?: string; label?: string; quantity: number; subtotal: number }> };
const methods = [
  ['cash', 'Efectivo'],
  ['card', 'Tarjeta'],
  ['transfer', 'Transferencia'],
] as const;
const id = (i: StockItem) => i.variantId ?? i.productId;

/** Venta rápida en piso: mismas reglas del servidor (precio, existencias, permisos e idempotencia). */
export const SellScreen = () => {
  const ws = useWorkspace();
  const [q, setQ] = useState('');
  const [items, setItems] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState<ModelGroup | null>(null);
  const [cart, setCart] = useState<Line[]>([]);
  const [checkout, setCheckout] = useState(false);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const load = useCallback(async () => {
    if (!ws.companyId || !ws.branchId) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiGet<{ items: StockItem[] }>('/stock/balances?' + new URLSearchParams({ companyId: ws.companyId, branchId: ws.branchId, q, page: '1', limit: '100' }).toString());
      setItems(data.items.filter((i) => i.isActive));
    } catch (e) {
      setError(ws.reportError(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.companyId, ws.branchId, q]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => setCart([]), [ws.branchId]);
  const groups = useMemo(() => groupByModel(items), [items]);
  const inCart = (i: StockItem) => cart.find((l) => id(l.item) === id(i))?.quantity ?? 0;
  const add = (i: StockItem) => {
    if (i.quantity - inCart(i) < 1) return;
    setReceipt(null);
    setCart((ls) => (ls.some((l) => id(l.item) === id(i)) ? ls.map((l) => (id(l.item) === id(i) ? { ...l, quantity: l.quantity + 1 } : l)) : [...ls, { item: i, quantity: 1 }]));
  };
  const units = cart.reduce((s, l) => s + l.quantity, 0);
  const gross = cart.reduce((s, l) => s + Math.round(l.item.price * 100) * l.quantity, 0) / 100;

  if (!ws.can('sales.create')) return <Empty title="Sin permiso para vender" text="Solicita el permiso a tu administrador." />;
  return (
    <View style={{ flex: 1, padding: 16 }}>
      <H1>Vender</H1>
      <Muted style={{ marginBottom: 10 }}>{ws.branchId ? 'Sucursal: ' + (ws.branches.find((b) => b._id === ws.branchId)?.name ?? '') : 'Elige la sucursal donde atiendes.'}</Muted>
      <BranchChips />
      {!ws.branchId ? (
        ws.branches.length ? <Notice text="Toca una sucursal para empezar a vender." /> : <Loading />
      ) : (
        <>
          {receipt ? <Notice tone="success" text={'Venta #' + folio(receipt._id) + ' registrada por ' + money(receipt.total) + '. Inventario y finanzas actualizados.'} action={{ label: 'Ok', onPress: () => setReceipt(null) }} /> : null}
          <Search label="Buscar modelo, marca, SKU o código" placeholder="Modelo, marca, SKU o código…" value={q} onChangeText={setQ} />
          {error ? <Notice tone="error" text={error} action={{ label: 'Reintentar', onPress: () => void load() }} /> : null}
          {loading && !items.length ? <Loading /> : null}
          <FlatList
            data={groups}
            keyExtractor={(g) => g.key}
            contentContainerStyle={{ paddingBottom: cart.length ? 90 : 16 }}
            ListEmptyComponent={!loading ? <Empty title={q ? 'Sin coincidencias' : 'No hay artículos en esta sucursal'} /> : undefined}
            renderItem={({ item: g }) => (
              <ListRow
                title={g.name}
                subtitle={money(g.price) + ' · ' + [g.brand, g.category].filter(Boolean).join(' · ')}
                accessibilityLabel={g.name + ', ' + pairs(g.stock) + ' disponibles'}
                left={<Photo uri={g.imageUrl} size={52} />}
                onPress={() => (g.legacy ? add(g.items[0]!) : setPicking(g))}
                right={<Badge label={g.stock > 0 ? pairs(g.stock) : 'Agotado'} tone={g.stock > 0 ? 'success' : 'danger'} />}
              />
            )}
          />
        </>
      )}
      {cart.length > 0 && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'Ver carrito: ' + units + ' pares, ' + money(gross)}
          onPress={() => setCheckout(true)}
          style={{ position: 'absolute', left: 16, right: 16, bottom: 12, minHeight: 56, borderRadius: 14, backgroundColor: c.ink, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18 }}
        >
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>
            {units} {units === 1 ? 'par' : 'pares'} · {money(gross)}
          </Text>
          <Text style={{ color: '#7FD9DD', fontWeight: '800' }}>Cobrar ›</Text>
        </Pressable>
      )}
      {picking ? <SizePicker group={picking} inCart={inCart} onAdd={add} onClose={() => setPicking(null)} /> : null}
      {checkout ? (
        <Checkout
          cart={cart}
          setCart={setCart}
          onClose={() => setCheckout(false)}
          onDone={async (sale) => {
            setCheckout(false);
            setCart([]);
            setReceipt(sale);
            await load();
          }}
        />
      ) : null}
    </View>
  );
};

const SizePicker = ({ group, inCart, onAdd, onClose }: { group: ModelGroup; inCart: (i: StockItem) => number; onAdd: (i: StockItem) => void; onClose: () => void }) => {
  const colors = [...new Set(group.items.map((i) => i.color ?? ''))];
  const [color, setColor] = useState(colors[0] ?? '');
  const sizes = group.items.filter((i) => (i.color ?? '') === color).sort((a, b) => sizeSort(a.size, b.size));
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(15,29,51,.4)' }} onPress={onClose} accessibilityLabel="Cerrar selección de talla" />
      <View style={{ backgroundColor: c.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, paddingBottom: 56 }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: c.text }}>{group.name}</Text>
        <Muted style={{ marginBottom: 12 }}>{money(group.price)} · toca una talla para agregarla</Muted>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12, flexGrow: 0 }}>
          {colors.map((col) => (
            <Chip key={col} label={col || 'Único'} active={col === color} onPress={() => setColor(col)} />
          ))}
        </ScrollView>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {sizes.map((i) => {
            const left = i.quantity - inCart(i);
            const out = left < 1;
            return (
              <Pressable
                key={id(i)}
                accessibilityRole="button"
                accessibilityState={{ disabled: out }}
                accessibilityLabel={'Talla ' + i.size + (out ? ', agotada' : ', ' + left + ' disponibles')}
                disabled={out}
                onPress={() => onAdd(i)}
                style={({ pressed }) => ({ width: 72, height: 64, borderRadius: 12, borderWidth: 1, borderColor: out ? c.border : c.borderStrong, backgroundColor: out ? c.surface2 : pressed ? c.primarySoft : c.surface, alignItems: 'center', justifyContent: 'center' })}
              >
                <Text style={{ fontSize: 18, fontWeight: '800', color: out ? c.text3 : c.text, textDecorationLine: out ? 'line-through' : 'none' }}>{i.size}</Text>
                <Text style={{ fontSize: 11, fontWeight: '700', color: out ? c.danger : left <= i.minStock ? c.warning : c.success }}>{out ? 'Agotado' : left + ' disp.'}</Text>
              </Pressable>
            );
          })}
        </View>
        <Button label="Listo" onPress={onClose} style={{ marginTop: 16 }} />
      </View>
    </Modal>
  );
};

const Checkout = ({ cart, setCart, onClose, onDone }: { cart: Line[]; setCart: (f: (l: Line[]) => Line[]) => void; onClose: () => void; onDone: (sale: Sale) => Promise<void> }) => {
  const ws = useWorkspace();
  const [method, setMethod] = useState<string>('cash');
  const [discount, setDiscount] = useState('');
  const [customer, setCustomer] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const key = useRef<{ payload: string; key: string } | null>(null);
  const gross = cart.reduce((s, l) => s + Math.round(l.item.price * 100) * l.quantity, 0);
  const disc = Math.round(Number(discount || 0) * 100);
  const invalid = !Number.isFinite(disc) || disc < 0 || disc > gross;
  const submit = async () => {
    if (saving || invalid || !cart.length) return;
    const payload = {
      companyId: ws.companyId,
      branchId: ws.branchId,
      customerId: customer,
      discount: disc / 100,
      paymentMethod: method,
      items: cart.map((l) => (l.item.variantId ? { variantId: l.item.variantId, quantity: l.quantity } : { productId: l.item.productId, quantity: l.quantity })),
    };
    const serialized = JSON.stringify(payload);
    if (key.current?.payload !== serialized) key.current = { payload: serialized, key: operationKey() };
    setSaving(true);
    setError('');
    try {
      const sale = await apiPost<Sale>('/sales', { ...payload, idempotencyKey: key.current.key });
      key.current = null;
      await onDone(sale);
    } catch (e) {
      setError(ws.reportError(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Sheet onClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border }}>
          <Text style={{ flex: 1, fontSize: 18, fontWeight: '800', color: c.text }}>Cobrar venta</Text>
          <Button label="Seguir vendiendo" variant="ghost" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
          {cart.map((l) => (
            <View key={id(l.item)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.border }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: c.text }}>{l.item.productName ?? l.item.label}</Text>
                <Muted>{l.item.size ? 'Talla ' + l.item.size + ' · ' + l.item.color + ' · ' : ''}{money(l.item.price)}</Muted>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={'Quitar uno de ' + l.item.sku} hitSlop={8} onPress={() => setCart((ls) => ls.flatMap((x) => (id(x.item) === id(l.item) ? (x.quantity > 1 ? [{ ...x, quantity: x.quantity - 1 }] : []) : [x])))} style={qtyBtn}>
                <Text style={qtyText}>−</Text>
              </Pressable>
              <Text style={{ minWidth: 22, textAlign: 'center', fontWeight: '800' }}>{l.quantity}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={'Agregar uno de ' + l.item.sku} hitSlop={8} disabled={l.quantity >= l.item.quantity} onPress={() => setCart((ls) => ls.map((x) => (id(x.item) === id(l.item) ? { ...x, quantity: x.quantity + 1 } : x)))} style={[qtyBtn, l.quantity >= l.item.quantity && { opacity: 0.4 }]}>
                <Text style={qtyText}>+</Text>
              </Pressable>
            </View>
          ))}
          <Text style={{ fontWeight: '800', color: c.text2, marginTop: 16, marginBottom: 8 }}>Forma de pago</Text>
          <View style={{ flexDirection: 'row', marginBottom: 12 }}>
            {methods.map(([k, label]) => (
              <Chip key={k} label={label} active={method === k} onPress={() => setMethod(k)} />
            ))}
          </View>
          {ws.customers.length > 0 && (
            <>
              <Text style={{ fontWeight: '800', color: c.text2, marginBottom: 8 }}>Cliente</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                <Chip label="Público general" active={!customer} onPress={() => setCustomer('')} />
                {ws.customers.map((x) => (
                  <Chip key={x._id} label={x.name} active={customer === x._id} onPress={() => setCustomer(x._id)} />
                ))}
              </ScrollView>
            </>
          )}
          <Text style={{ fontWeight: '800', color: c.text2, marginBottom: 8 }}>Descuento total (MXN)</Text>
          <TextInput accessibilityLabel="Descuento total" keyboardType="decimal-pad" value={discount} onChangeText={setDiscount} placeholder="0.00" placeholderTextColor="#8C97A8" style={{ minHeight: 48, borderWidth: 1, borderColor: invalid ? c.danger : c.borderStrong, borderRadius: 10, paddingHorizontal: 14, backgroundColor: c.surface, fontSize: 15, color: c.text }} />
          {invalid ? <Text style={{ color: c.danger, marginTop: 4 }}>El descuento no puede superar el subtotal.</Text> : null}
          <View style={{ marginTop: 16, gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Muted>Subtotal</Muted>
              <Text>{money(gross / 100)}</Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
              <Text style={{ fontSize: 20, fontWeight: '800' }}>Total</Text>
              <Text style={{ fontSize: 20, fontWeight: '800' }}>{money(Math.max(0, gross - (invalid ? 0 : disc)) / 100)}</Text>
            </View>
          </View>
          {error ? <View style={{ marginTop: 12 }}><Notice tone="error" text={error} /></View> : null}
          <Button label={saving ? 'Registrando…' : 'Cobrar ' + money(Math.max(0, gross - (invalid ? 0 : disc)) / 100)} onPress={() => void submit()} loading={saving} disabled={invalid || !cart.length} style={{ marginTop: 18 }} />
          <Muted style={{ marginTop: 8, textAlign: 'center' }}>El servidor confirma precio y existencias. No procesa cargos bancarios.</Muted>
        </ScrollView>
      </View>
    </Sheet>
  );
};
const qtyBtn = { width: 40, height: 40, borderRadius: 10, borderWidth: 1, borderColor: c.borderStrong, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: c.surface };
const qtyText = { fontSize: 18, fontWeight: '800' as const, color: c.text };
