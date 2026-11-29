import { useCallback, useEffect, useState } from 'react';
import { FlatList, Linking, ScrollView, Text, View } from 'react-native';
import { modulesFor, type MobileModule } from '../components/moduleNavigation';
import { API_URL, apiGet, getHealthStatus } from '../lib/api';
import { Badge, Button, Card, Chip, Empty, H1, Kpi, ListRow, Loading, Muted, Notice, Search, c, money, pairs } from '../ui/kit';
import { useWorkspace } from '../ui/workspace';
import { DocumentsScreen } from './SalesScreen';

type Party = { _id: string; name: string; phone?: string; email?: string; isActive: boolean; companyId?: string | { _id: string } };
type Sub = MobileModule['key'] | null;

export const MoreScreen = ({ onLogout, loggingOut }: { onLogout: () => void; loggingOut: boolean }) => {
  const ws = useWorkspace();
  const [sub, setSub] = useState<Sub>(null);
  const items = modulesFor(ws.user).filter((m) => m.group === 'Más');
  if (sub)
    return (
      <View style={{ flex: 1 }}>
        <Button label="‹ Más opciones" variant="ghost" onPress={() => setSub(null)} style={{ alignSelf: 'flex-start', marginLeft: 4 }} accessibilityLabel="Volver a más opciones" />
        {sub === 'customers' && <PartyScreen kind="customers" />}
        {sub === 'suppliers' && <PartyScreen kind="suppliers" />}
        {sub === 'purchases' && <DocumentsScreen kind="purchase" />}
        {sub === 'reports' && <ReportsScreen />}
        {sub === 'profile' && <ProfileScreen onLogout={onLogout} loggingOut={loggingOut} />}
      </View>
    );
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <H1>Más</H1>
      <Muted style={{ marginBottom: 12 }}>Consultas adicionales según los permisos de tu cuenta.</Muted>
      <Card>
        {items.map((m) => (
          <ListRow key={m.key} title={m.icon + '  ' + m.name} subtitle={m.detail} onPress={() => setSub(m.key)} accessibilityLabel={m.name + '. ' + m.detail} />
        ))}
      </Card>
      <Button label={loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'} variant="danger" onPress={onLogout} loading={loggingOut} />
    </ScrollView>
  );
};

const PartyScreen = ({ kind }: { kind: 'customers' | 'suppliers' }) => {
  const ws = useWorkspace();
  const [list, setList] = useState<Party[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiGet<Party[]>('/' + kind);
      setList(data.filter((p) => !ws.companyId || (typeof p.companyId === 'object' ? p.companyId?._id : p.companyId) === ws.companyId));
    } catch (e) {
      setError(ws.reportError(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, ws.companyId]);
  useEffect(() => {
    void load();
  }, [load]);
  const term = q.trim().toLocaleLowerCase();
  const shown = list.filter((p) => p.isActive && (!term || [p.name, p.phone, p.email].join(' ').toLocaleLowerCase().includes(term)));
  return (
    <View style={{ flex: 1, paddingHorizontal: 16 }}>
      <H1>{kind === 'customers' ? 'Clientes' : 'Proveedores'}</H1>
      <Muted style={{ marginBottom: 10 }}>{shown.length} activos</Muted>
      <Search label="Buscar por nombre, teléfono o correo" placeholder="Nombre, teléfono o correo…" value={q} onChangeText={setQ} />
      {error ? <Notice tone="error" text={error} action={{ label: 'Reintentar', onPress: () => void load() }} /> : null}
      {loading && !list.length ? <Loading /> : null}
      <FlatList
        data={shown}
        keyExtractor={(p) => p._id}
        ListEmptyComponent={!loading ? <Empty title="Sin registros" /> : undefined}
        renderItem={({ item: p }) => (
          <ListRow
            title={p.name}
            subtitle={[p.phone, p.email].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
            onPress={p.phone ? () => void Linking.openURL('tel:' + p.phone) : undefined}
            accessibilityLabel={p.name + (p.phone ? '. Toca para llamar' : '')}
          />
        )}
      />
    </View>
  );
};

type Report = { identity: { company: string; branch: string }; summary: { salesTotal: number; purchaseTotal: number; income: number; expense: number; balance: number }; inventory: { inventoryUnits: number; lowStock: number }; topProducts: Array<{ sku: string; label: string; quantity: number; total: number }> };
/** Fecha LOCAL AAAA-MM-DD (no UTC): después de las 18:00 en México, UTC ya es el día siguiente. */
const iso = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const ReportsScreen = () => {
  const ws = useWorkspace();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    setData(null);
    try {
      const to = new Date();
      const q = new URLSearchParams({ companyId: ws.companyId, from: iso(new Date(to.getTime() - (days - 1) * 86400000)), to: iso(to), ...(ws.branchId ? { branchId: ws.branchId } : {}) });
      setData(await apiGet<Report>('/reports/summary?' + q.toString()));
    } catch (e) {
      setError(ws.reportError(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, ws.companyId, ws.branchId]);
  useEffect(() => {
    if (ws.companyId) void load();
  }, [load, ws.companyId]);
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}>
      <H1>Reportes</H1>
      <Muted style={{ marginBottom: 10 }}>Mismos totales que el reporte ejecutivo. El PDF se descarga desde JAFORA Web.</Muted>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
        {[7, 30, 90].map((d) => (
          <Chip key={d} label={d + ' días'} active={days === d} onPress={() => setDays(d)} />
        ))}
      </ScrollView>
      {error ? <Notice tone="error" text={error} action={{ label: 'Reintentar', onPress: () => void load() }} /> : null}
      {!data && !error ? <Loading /> : null}
      {data ? (
        <>
          <Muted style={{ marginBottom: 8 }}>{data.identity.company} · {data.identity.branch}</Muted>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            <Kpi label="Ventas netas" value={money(data.summary.salesTotal)} />
            <Kpi label="Compras recibidas" value={money(data.summary.purchaseTotal)} />
            <Kpi label="Ingresos" value={money(data.summary.income)} />
            <Kpi label="Egresos" value={money(data.summary.expense)} />
            <Kpi label="Flujo neto" value={money(data.summary.balance)} hint="no es utilidad contable" tone={data.summary.balance < 0 ? c.danger : undefined} />
            <Kpi label="Pares / alertas" value={data.inventory.inventoryUnits + ' / ' + data.inventory.lowStock} hint="inventario actual" />
          </View>
          <Card title="Modelos más vendidos">
            {data.topProducts.slice(0, 8).map((p) => (
              <ListRow key={p.sku} title={p.label} subtitle={pairs(p.quantity)} right={<Text style={{ fontWeight: '800' }}>{money(p.total)}</Text>} />
            ))}
            {!data.topProducts.length && <Empty title="Sin ventas en el periodo" />}
          </Card>
        </>
      ) : null}
    </ScrollView>
  );
};

const ProfileScreen = ({ onLogout, loggingOut }: { onLogout: () => void; loggingOut: boolean }) => {
  const ws = useWorkspace();
  const [health, setHealth] = useState<'checking' | 'ok' | 'down'>('checking');
  const check = useCallback(() => {
    setHealth('checking');
    getHealthStatus()
      .then(() => {
        setHealth('ok');
        ws.setOffline(false);
      })
      .catch(() => setHealth('down'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(check, [check]);
  const perms = ws.user.roles.flatMap((r) => r.permissions);
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}>
      <H1>Mi cuenta</H1>
      <Card style={{ marginTop: 10 }}>
        <Text style={{ fontSize: 16, fontWeight: '800', color: c.text }}>{[ws.user.firstName, ws.user.lastName].filter(Boolean).join(' ') || ws.user.username}</Text>
        <Muted>{ws.user.email}</Muted>
        <Muted>{ws.companyName}</Muted>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {ws.user.roles.map((r) => (
            <Badge key={r.name} label={r.name} tone="info" />
          ))}
        </View>
      </Card>
      <Card title="Conexión">
        <ListRow
          title={health === 'ok' ? 'Conectado con JAFORA' : health === 'down' ? 'Sin conexión con el servidor' : 'Comprobando…'}
          subtitle={API_URL.replace(/\/api\/v1$/, '')}
          right={<Badge label={health === 'ok' ? 'En línea' : health === 'down' ? 'Sin conexión' : '…'} tone={health === 'ok' ? 'success' : health === 'down' ? 'danger' : 'neutral'} />}
        />
        <Button label="Probar conexión" variant="secondary" onPress={check} style={{ marginTop: 10 }} />
      </Card>
      <Card title="Permisos de esta cuenta">
        <Muted>{perms.includes('*') ? 'Acceso total de plataforma' : perms.length + ' permisos: ' + perms.join(', ')}</Muted>
      </Card>
      <Button label={loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'} variant="danger" onPress={onLogout} loading={loggingOut} />
    </ScrollView>
  );
};
