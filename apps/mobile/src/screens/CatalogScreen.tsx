import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, ScrollView, Text, View } from 'react-native';
import { apiGet } from '../lib/api';
import { Badge, Button, Chip, Empty, H1, ListRow, Loading, Muted, Notice, Search, Sheet, c, money, pairs } from '../ui/kit';
import { Photo, PhotoManager, type ProductPhoto } from '../ui/photos';
import { useWorkspace } from '../ui/workspace';

export type StockItem = {
  productId: string;
  variantId?: string;
  sku: string;
  label: string;
  barcode?: string | null;
  productName?: string | null;
  brand?: string;
  category?: string;
  imageUrl?: string | null;
  size?: string;
  color?: string;
  price: number;
  quantity: number;
  minStock: number;
  isActive: boolean;
};
export type ModelGroup = { key: string; productId: string; name: string; brand: string; category: string; imageUrl: string | null; items: StockItem[]; stock: number; price: number; legacy: boolean };
export const sizeSort = (a?: string, b?: string) => {
  const x = Number(a),
    y = Number(b);
  return Number.isFinite(x) && Number.isFinite(y) ? x - y : String(a).localeCompare(String(b));
};
export const groupByModel = (items: StockItem[]): ModelGroup[] => {
  const map = new Map<string, ModelGroup>();
  for (const i of items) {
    const legacy = !i.variantId;
    const key = legacy ? 'p:' + i.productId : i.productId;
    const g = map.get(key) ?? { key, productId: i.productId, name: i.productName ?? i.label, brand: i.brand ?? '', category: i.category ?? '', imageUrl: null, items: [], stock: 0, price: i.price, legacy };
    g.items.push(i);
    g.imageUrl ??= i.imageUrl ?? null;
    g.stock += Math.max(0, i.quantity);
    g.price = Math.min(g.price, i.price);
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
};
type Model = { _id: string; name: string; brand: string; model: string; category: string; sku: string; isActive: boolean; coverUrl?: string | null };
type Availability = {
  product: { name: string; brand: string; category: string; sku: string };
  images?: ProductPhoto[];
  branches: Array<{ _id: string; name: string }>;
  variants: Array<{ variantId: string; sku: string; size: string; color: string; price: number; minStock: number; isActive: boolean; byBranch: Record<string, number> }>;
};

export const BranchChips = () => {
  const ws = useWorkspace();
  if (ws.branches.length <= 1) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10, flexGrow: 0 }}>
      {ws.branches.map((b) => (
        <Chip key={b._id} label={b.name} active={ws.branchId === b._id} onPress={() => ws.setBranchId(b._id)} />
      ))}
    </ScrollView>
  );
};

/** Consulta de calzado: «¿Tenemos este modelo en talla 26? ¿En qué color y en qué sucursal?» */
export const CatalogScreen = () => {
  const ws = useWorkspace();
  const byCatalog = ws.can('products.read');
  const [q, setQ] = useState('');
  const [models, setModels] = useState<Model[]>([]);
  const [stock, setStock] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!ws.companyId) return;
    setLoading(true);
    setError('');
    try {
      if (byCatalog) {
        const data = await apiGet<{ items: Model[] }>('/catalog/models?' + new URLSearchParams({ companyId: ws.companyId, q, limit: '100' }).toString());
        setModels(data.items);
      }
      if (ws.branchId && ws.canAny(['inventory.read', 'sales.create'])) {
        const data = await apiGet<{ items: StockItem[] }>('/stock/balances?' + new URLSearchParams({ companyId: ws.companyId, branchId: ws.branchId, q, page: '1', limit: '100' }).toString());
        setStock(data.items.filter((i) => i.isActive));
      }
    } catch (e) {
      setError(ws.reportError(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.companyId, ws.branchId, q, byCatalog]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);
  const groups = useMemo(() => groupByModel(stock), [stock]);
  const rows = byCatalog
    ? models.map((m) => ({ id: m._id, name: m.name, image: m.coverUrl ?? null, sub: [m.brand, m.category].filter(Boolean).join(' · '), pairs: groups.find((g) => g.productId === m._id)?.stock }))
    : groups.filter((g) => !g.legacy).map((g) => ({ id: g.productId, name: g.name, image: g.imageUrl, sub: [g.brand, g.category].filter(Boolean).join(' · '), pairs: g.stock }));
  return (
    <View style={{ flex: 1, padding: 16 }}>
      <H1>Calzado</H1>
      <Muted style={{ marginBottom: 10 }}>Busca un modelo para ver tallas, colores y existencias por sucursal.</Muted>
      <Search label="Buscar modelo, marca o SKU" placeholder="Modelo, marca o SKU…" value={q} onChangeText={setQ} />
      <BranchChips />
      {error ? <Notice tone="error" text={error} action={{ label: 'Reintentar', onPress: () => void load() }} /> : null}
      {!byCatalog && !ws.branchId ? <Notice text="Elige una sucursal para consultar sus existencias." /> : null}
      {loading && !rows.length ? <Loading /> : null}
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        ListEmptyComponent={!loading ? <Empty title={q ? 'Sin coincidencias' : 'Sin modelos registrados'} /> : undefined}
        renderItem={({ item }) => (
          <ListRow
            title={item.name}
            subtitle={item.sub}
            left={<Photo uri={item.image} size={48} />}
            onPress={() => setOpen(item.id)}
            right={item.pairs !== undefined ? <Badge label={pairs(item.pairs)} tone={item.pairs > 0 ? 'success' : 'danger'} /> : undefined}
          />
        )}
      />
      {open ? <ModelSheet productId={open} onClose={() => setOpen(null)} /> : null}
    </View>
  );
};

const ModelSheet = ({ productId, onClose }: { productId: string; onClose: () => void }) => {
  const ws = useWorkspace();
  const [data, setData] = useState<Availability | null>(null);
  const [error, setError] = useState('');
  const [color, setColor] = useState('');
  const [photos, setPhotos] = useState<ProductPhoto[]>([]);
  useEffect(() => {
    apiGet<Availability>('/stock/availability?' + new URLSearchParams({ companyId: ws.companyId, productId }).toString())
      .then((d) => {
        setData(d);
        setPhotos(d.images ?? []);
        setColor(d.variants.find((v) => v.isActive)?.color ?? '');
      })
      .catch((e) => setError(ws.reportError(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);
  const active = data?.variants.filter((v) => v.isActive) ?? [];
  const colors = [...new Set(active.map((v) => v.color))];
  const sizes = active.filter((v) => v.color === color).sort((a, b) => sizeSort(a.size, b.size));
  return (
    <Sheet onClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.surface }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: c.text }}>{data?.product.name ?? 'Cargando…'}</Text>
            {data ? <Muted>{[data.product.brand, data.product.category, data.product.sku].filter(Boolean).join(' · ')}</Muted> : null}
          </View>
          <Button label="Cerrar" variant="ghost" onPress={onClose} accessibilityLabel="Cerrar detalle del modelo" />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          {error ? <Notice tone="error" text={error} /> : null}
          {!data && !error ? <Loading /> : null}
          {data ? (
            <View style={{ marginBottom: 14 }}>
              {(() => {
                const key = color.normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleUpperCase('es-MX');
                const exact = photos.find((p) => p.colorKey && p.colorKey === key);
                const shown = exact ?? photos.find((p) => !p.colorKey) ?? photos[0];
                return (
                  <>
                    <Photo size="fill" uri={shown?.url} label={'Fotografía de ' + data.product.name + (color ? ', color ' + color : '')} />
                    {color && shown && !exact && shown.color ? <Muted style={{ marginTop: 4, color: c.warning }}>Foto de otro color: {shown.color}</Muted> : null}
                  </>
                );
              })()}
            </View>
          ) : null}
          {data && !active.length ? <Empty title="Este modelo aún no tiene tallas activas" /> : null}
          {data && active.length ? (
            <>
              <Text style={{ fontWeight: '800', color: c.text2, marginBottom: 8 }}>Color</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
                {colors.map((col) => (
                  <Chip key={col} label={col} active={col === color} onPress={() => setColor(col)} count={active.filter((v) => v.color === col).reduce((s, v) => s + Object.values(v.byBranch).reduce((a, b) => a + b, 0), 0)} />
                ))}
              </ScrollView>
              <Text style={{ fontWeight: '800', color: c.text2, marginBottom: 8 }}>Pares por talla y sucursal</Text>
              <View style={{ backgroundColor: c.surface, borderRadius: 12, borderWidth: 1, borderColor: c.border }}>
                <View style={{ flexDirection: 'row', backgroundColor: c.surface2, borderTopLeftRadius: 12, borderTopRightRadius: 12 }}>
                  <Text style={[cell, { flex: 1.2, textAlign: 'left', color: c.text3 }]}>Talla</Text>
                  {data.branches.map((b) => (
                    <Text key={b._id} style={[cell, { color: c.text3 }]} numberOfLines={1}>
                      {b.name.split(' ')[0]}
                    </Text>
                  ))}
                  <Text style={[cell, { color: c.text3 }]}>Precio</Text>
                </View>
                {sizes.map((v) => (
                  <View key={v.variantId} style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: c.border }} accessible accessibilityLabel={'Talla ' + v.size + ': ' + data.branches.map((b) => b.name + ' ' + pairs(v.byBranch[b._id] ?? 0)).join(', ')}>
                    <Text style={[cell, { flex: 1.2, textAlign: 'left', fontWeight: '800' }]}>{v.size}</Text>
                    {data.branches.map((b) => {
                      const n = v.byBranch[b._id] ?? 0;
                      return (
                        <Text key={b._id} style={[cell, { fontWeight: '800', color: n <= 0 ? c.danger : n <= v.minStock ? c.warning : c.success, backgroundColor: n <= 0 ? c.dangerBg : n <= v.minStock ? c.warningBg : undefined }]}>
                          {n}
                        </Text>
                      );
                    })}
                    <Text style={[cell, { fontSize: 12 }]}>{money(v.price)}</Text>
                  </View>
                ))}
              </View>
              <Muted style={{ marginTop: 8 }}>Verde: disponible · Ámbar: en o bajo mínimo · Rojo: agotado.</Muted>
            </>
          ) : null}
          {data ? <PhotoManager productId={productId} colors={colors} onChange={setPhotos} /> : null}
        </ScrollView>
      </View>
    </Sheet>
  );
};
const cell = { flex: 1, paddingVertical: 12, paddingHorizontal: 6, textAlign: 'center' as const, fontSize: 14, color: c.text };

