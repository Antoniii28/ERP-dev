import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, Text, View } from 'react-native';
import { apiGet } from '../lib/api';
import { Badge, Button, Chip, Empty, H1, ListRow, Loading, Muted, Notice, Sheet, c, dateTime, folio, money, statusText } from '../ui/kit';
import { useWorkspace } from '../ui/workspace';

type Ref = { _id: string; name?: string } | string | null | undefined;
export type Doc = {
  _id: string;
  createdAt: string;
  status: string;
  total: number;
  discount?: number;
  refundedTotal?: number;
  paymentMethod?: string;
  branchId?: Ref;
  customerId?: Ref;
  supplierId?: Ref;
  items: Array<{ sku?: string; label?: string; quantity: number; returnedQuantity?: number; subtotal: number }>;
};
const name = (r: Ref) => (typeof r === 'object' && r ? r.name ?? '' : '');
const refId = (r: Ref) => (typeof r === 'string' ? r : r?._id ?? '');
const payment: Record<string, string> = { cash: 'Efectivo', card: 'Tarjeta', transfer: 'Transferencia' };
const periods = { today: 'Hoy', '7d': '7 días', all: 'Todo' } as const;

/** Historial de ventas o compras (solo consulta; las reversiones se realizan en la Web). */
export const DocumentsScreen = ({ kind }: { kind: 'sale' | 'purchase' }) => {
  const ws = useWorkspace();
  const [docs, setDocs] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<keyof typeof periods>(kind === 'sale' ? 'today' : 'all');
  const [open, setOpen] = useState<Doc | null>(null);
  const load = useCallback(async () => {
    if (!ws.companyId) return;
    setLoading(true);
    setError('');
    try {
      setDocs(await apiGet<Doc[]>((kind === 'sale' ? '/sales' : '/purchases') + '?companyId=' + ws.companyId));
      ws.setOffline(false);
    } catch (e) {
      setError(ws.reportError(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws.companyId, kind]);
  useEffect(() => {
    void load();
  }, [load]);
  const shown = useMemo(() => {
    const since = period === 'today' ? new Date(new Date().setHours(0, 0, 0, 0)) : period === '7d' ? new Date(Date.now() - 6 * 86400000) : null;
    return docs.filter((d) => (!ws.branchId || refId(d.branchId) === ws.branchId) && (!since || new Date(d.createdAt) >= since));
  }, [docs, period, ws.branchId]);
  const done = shown.filter((d) => d.status === 'completed');
  const net = done.reduce((s, d) => s + d.total - (d.refundedTotal ?? 0), 0);
  return (
    <View style={{ flex: 1, padding: 16 }}>
      <H1>{kind === 'sale' ? 'Ventas' : 'Compras recibidas'}</H1>
      <Muted style={{ marginBottom: 10 }}>
        {done.length} {kind === 'sale' ? 'tickets' : 'compras'} · {money(net)} {kind === 'sale' ? 'netos' : ''}
      </Muted>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10, flexGrow: 0 }}>
        {(Object.keys(periods) as Array<keyof typeof periods>).map((p) => (
          <Chip key={p} label={periods[p]} active={period === p} onPress={() => setPeriod(p)} />
        ))}
        {ws.branches.length > 1 && <Chip label="Todas las sucursales" active={!ws.branchId} onPress={() => ws.setBranchId('')} />}
        {ws.branches.length > 1 && ws.branches.map((b) => <Chip key={b._id} label={b.name} active={ws.branchId === b._id} onPress={() => ws.setBranchId(b._id)} />)}
      </ScrollView>
      {error ? <Notice tone="error" text={error} action={{ label: 'Reintentar', onPress: () => void load() }} /> : null}
      {loading && !docs.length ? <Loading /> : null}
      <FlatList
        data={shown}
        keyExtractor={(d) => d._id}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => { setPulling(true); void load().finally(() => setPulling(false)); }} />}
        ListEmptyComponent={!loading ? <Empty title={kind === 'sale' ? 'Sin ventas en este periodo' : 'Sin compras registradas'} /> : undefined}
        renderItem={({ item: d }) => (
          <ListRow
            title={(kind === 'sale' ? 'Venta #' : 'Compra #') + folio(d._id)}
            subtitle={dateTime(d.createdAt) + ' · ' + name(d.branchId) + ' · ' + (name(kind === 'sale' ? d.customerId : d.supplierId) || (kind === 'sale' ? 'Público general' : 'Sin proveedor'))}
            onPress={() => setOpen(d)}
            right={
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text style={{ fontWeight: '800', color: c.text }}>{money(d.total)}</Text>
                {d.status !== 'completed' ? <Badge label={statusText[d.status]?.[0] ?? d.status} tone={statusText[d.status]?.[1]} /> : null}
              </View>
            }
          />
        )}
      />
      {open ? (
        <Sheet onClose={() => setOpen(null)}>
          <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
              <Text style={{ flex: 1, fontSize: 18, fontWeight: '800', color: c.text }}>
                {(kind === 'sale' ? 'Venta #' : 'Compra #') + folio(open._id)}
              </Text>
              <Button label="Cerrar" variant="ghost" onPress={() => setOpen(null)} />
            </View>
            <Badge label={kind === 'purchase' && open.status === 'completed' ? 'Recibida' : statusText[open.status]?.[0] ?? open.status} tone={statusText[open.status]?.[1]} />
            <Muted style={{ marginVertical: 8 }}>
              {dateTime(open.createdAt)} · {name(open.branchId)}
              {open.paymentMethod ? ' · ' + (payment[open.paymentMethod] ?? open.paymentMethod) : ''}
            </Muted>
            {open.items.map((l, i) => (
              <ListRow key={i} title={l.quantity + ' × ' + (l.label ?? l.sku ?? 'Artículo')} subtitle={(l.sku ?? '') + (l.returnedQuantity ? ' · ' + l.returnedQuantity + ' devuelto(s)' : '')} right={<Text style={{ fontWeight: '700' }}>{money(l.subtotal)}</Text>} />
            ))}
            {(open.discount ?? 0) > 0 && <ListRow title="Descuento" right={<Text>−{money(open.discount)}</Text>} />}
            {(open.refundedTotal ?? 0) > 0 && <ListRow title="Devuelto" right={<Text>−{money(open.refundedTotal)}</Text>} />}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
              <Text style={{ fontSize: 20, fontWeight: '800' }}>Total</Text>
              <Text style={{ fontSize: 20, fontWeight: '800' }}>{money(open.total)}</Text>
            </View>
            <Muted style={{ marginTop: 12 }}>Las devoluciones y cancelaciones se registran desde JAFORA Web con su motivo.</Muted>
          </ScrollView>
        </Sheet>
      ) : null}
    </View>
  );
};
