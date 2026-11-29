import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { apiGet } from '../lib/api';
import { Badge, Button, Card, Chip, Empty, H1, Kpi, ListRow, Loading, Muted, Notice, c, dateTime, folio, money, pairs } from '../ui/kit';
import { useWorkspace } from '../ui/workspace';

type Overview = {
  summary: { salesTotal: number; salesCount: number; averageTicket: number; income: number; expense: number; openOrders: number; previousSalesTotal: number | null };
  trend: Array<{ date: string; sales: number }>;
  topProducts: Array<{ sku: string; label: string; quantity: number; total: number }>;
  /** Agrupado por modelo (todas sus tallas y colores). */
  topModels?: Array<{ productId: string; name: string; quantity: number; total: number }>;
  inventory: { inventoryUnits: number; lowStock: number; outOfStock?: number; alerts: Array<{ id: string; name: string; sku: string; quantity: number; minStock: number; branchName: string }> };
  recentSales: Array<{ _id: string; createdAt: string; total: number; status: string; items: number; branch: string }>;
};
/** Fecha LOCAL AAAA-MM-DD (no UTC): después de las 18:00 en México, UTC ya es el día siguiente. */
const iso = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const ranges = { today: 'Hoy', '7d': '7 días', '30d': '30 días' } as const;
type Range = keyof typeof ranges;

export const HomeScreen = ({ go }: { go: (key: 'sell' | 'catalog' | 'sales') => void }) => {
  const ws = useWorkspace();
  const [range, setRange] = useState<Range>('7d');
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // H-13: el indicador de «deslizar para actualizar» solo aparece cuando la persona desliza.
  const [pulling, setPulling] = useState(false);
  const name = ws.user.firstName || ws.user.username;
  const load = useCallback(async () => {
    if (!ws.can('reports.read') || !ws.companyId) return;
    setLoading(true);
    setError('');
    try {
      const to = new Date();
      const from = new Date(to.getTime() - ((range === 'today' ? 1 : range === '7d' ? 7 : 30) - 1) * 86400000);
      const q = new URLSearchParams({ companyId: ws.companyId, from: iso(from), to: iso(to), ...(ws.branchId ? { branchId: ws.branchId } : {}) });
      setData(await apiGet<Overview>('/dashboard/overview?' + q.toString()));
      ws.setOffline(false);
    } catch (e) {
      setError(ws.reportError(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, ws.companyId, ws.branchId]);
  useEffect(() => {
    void load();
  }, [load]);
  const max = Math.max(...(data?.trend.map((t) => t.sales) ?? [1]), 1);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => { setPulling(true); void load().finally(() => setPulling(false)); }} />}>
      <H1>Hola, {name}</H1>
      <Muted style={{ marginBottom: 12 }}>{ws.companyName || 'Tu tienda'}{ws.branchId ? ' · ' + (ws.branches.find((b) => b._id === ws.branchId)?.name ?? '') : ''}</Muted>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
        {ws.can('sales.create') && <Button label="Nueva venta" icon="＋" onPress={() => go('sell')} style={{ flex: 1 }} />}
        {ws.canAny(['products.read', 'inventory.read']) && <Button label="Buscar calzado" variant="secondary" onPress={() => go('catalog')} style={{ flex: 1 }} />}
      </View>
      {!ws.can('reports.read') ? (
        <Card>
          <Empty title="Tu jornada empieza aquí" text="Las cifras del negocio se muestran a los roles con permiso de reportes." />
        </Card>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
            {(Object.keys(ranges) as Range[]).map((r) => (
              <Chip key={r} label={ranges[r]} active={range === r} onPress={() => setRange(r)} />
            ))}
            {ws.branches.length > 1 && <Chip label="Todas" active={!ws.branchId} onPress={() => ws.setBranchId('')} />}
            {ws.branches.length > 1 && ws.branches.map((b) => <Chip key={b._id} label={b.name} active={ws.branchId === b._id} onPress={() => ws.setBranchId(b._id)} />)}
          </ScrollView>
          {error ? <Notice tone="error" text={error} action={{ label: 'Reintentar', onPress: () => void load() }} /> : null}
          {!data && !error ? <Loading label="Calculando el resumen…" /> : null}
          {data && loading && !pulling ? <Muted style={{ marginBottom: 8 }}>Actualizando…</Muted> : null}
          {data ? (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                <Kpi label="Ventas netas" value={money(data.summary.salesTotal)} hint={data.summary.salesCount + (data.summary.salesCount === 1 ? ' ticket' : ' tickets')} />
                <Kpi label="Ticket promedio" value={money(data.summary.averageTicket)} />
                <Kpi label="Pares en inventario" value={String(data.inventory.inventoryUnits)} hint="al momento" />
                <Kpi
                  label="Por reponer"
                  value={String(data.inventory.lowStock)}
                  hint={data.inventory.outOfStock != null ? data.inventory.outOfStock + ' agotadas · ' + (data.inventory.lowStock - data.inventory.outOfStock) + ' bajas' : 'tallas por sucursal en o bajo mínimo'}
                  tone={data.inventory.lowStock ? c.warning : undefined}
                />
              </View>
              {data.trend.length > 1 && (
                <Card title="Ventas por día">
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 90, gap: 3 }} accessible accessibilityLabel={'Gráfica de ventas por día, máximo ' + money(max)}>
                    {data.trend.slice(-30).map((t) => (
                      <View key={t.date} style={{ flex: 1, height: Math.max(2, (t.sales / max) * 88), backgroundColor: c.chart, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
                    ))}
                  </View>
                  <Muted style={{ marginTop: 6 }}>Máximo diario: {money(max)}</Muted>
                </Card>
              )}
              <Card title="Necesita atención">
                {data.inventory.alerts.length === 0 && !data.summary.openOrders ? (
                  <Text style={{ color: c.success, fontWeight: '700' }}>✓ Sin alertas de stock ni compras pendientes</Text>
                ) : null}
                {data.summary.openOrders > 0 && <ListRow title={data.summary.openOrders + (data.summary.openOrders === 1 ? ' orden de compra por recibir' : ' órdenes de compra por recibir')} subtitle="Revisa la recepción en la Web" />}
                {data.inventory.alerts.slice(0, 4).map((a) => (
                  <ListRow
                    key={a.id}
                    title={a.name.replace(' · ' + a.branchName, '')}
                    subtitle={a.branchName + ' · ' + a.sku}
                    right={<Badge label={a.quantity + ' / mín. ' + a.minStock} tone={a.quantity <= 0 ? 'danger' : 'warning'} />}
                  />
                ))}
              </Card>
              <Card title="Más vendidos">
                {(data.topModels ?? data.topProducts).length ? (
                  (data.topModels ?? data.topProducts.map((p) => ({ productId: p.sku, name: p.label, quantity: p.quantity, total: p.total }))).slice(0, 5).map((p) => <ListRow key={p.productId} title={p.name} subtitle={pairs(p.quantity)} right={<Text style={{ fontWeight: '800' }}>{money(p.total)}</Text>} />)
                ) : (
                  <Empty title="Aún no hay ventas en el periodo" />
                )}
              </Card>
              <Card title="Últimas ventas" right={ws.can('sales.read') ? <Text onPress={() => go('sales')} style={{ color: c.primary, fontWeight: '800' }} accessibilityRole="link">Ver todas</Text> : undefined}>
                {data.recentSales.slice(0, 5).map((s) => (
                  <ListRow key={s._id} title={'Venta #' + folio(s._id)} subtitle={dateTime(s.createdAt) + ' · ' + s.branch + ' · ' + pairs(s.items)} right={<Text style={{ fontWeight: '800' }}>{money(s.total)}</Text>} />
                ))}
                {!data.recentSales.length && <Empty title="Sin ventas recientes" />}
              </Card>
            </>
          ) : null}
        </>
      )}
    </ScrollView>
  );
};
