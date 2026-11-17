import type { FootwearVariant, InventoryBalance, PagedResult } from '@erp/types';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { apiGet, ApiError, type MobileUser } from '../lib/api';
type Choice = { _id: string; name: string; companyId?: string };
export const CatalogStockModule = ({
  user,
  mode,
  onBack,
  onUnauthorized,
}: {
  user: MobileUser;
  mode: 'stock' | 'catalog';
  onBack: () => void;
  onUnauthorized: () => void;
}) => {
  const [companies, setCompanies] = useState<Choice[]>([]),
    [branches, setBranches] = useState<Choice[]>([]);
  const [company, setCompany] = useState(user.companyId ?? ''),
    [branch, setBranch] = useState('');
  const [q, setQ] = useState(''),
    [search, setSearch] = useState(''),
    [page, setPage] = useState(1);
  const [stock, setStock] = useState<InventoryBalance[]>([]),
    [variants, setVariants] = useState<FootwearVariant[]>([]),
    [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false),
    [error, setError] = useState('');
  const generation = useRef(0);
  useEffect(() => {
    let active = true;
    apiGet<{ companies: Choice[]; branches: Choice[] }>('/operations/lookups')
      .then((data) => {
        if (active) {
          setCompanies(data.companies);
          setBranches(data.branches);
        }
      })
      .catch((e) => {
        if (active) {
          if (e instanceof ApiError && e.code === 'unauthorized') onUnauthorized();
          else setError(e instanceof Error ? e.message : 'No fue posible consultar las sucursales');
        }
      });
    return () => {
      active = false;
    };
  }, [onUnauthorized]);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setStock([]);
    setVariants([]);
    setTotal(0);
    setError('');
    if (!company || (mode === 'stock' && !branch)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const query = new URLSearchParams({
        companyId: company,
        q: search,
        page: String(page),
        limit: '25',
        ...(mode === 'stock' ? { branchId: branch } : { active: 'true' }),
      });
      if (mode === 'stock') {
        const data = await apiGet<PagedResult<InventoryBalance>>('/stock/balances?' + query);
        if (current === generation.current) {
          setStock(data.items);
          setTotal(data.total);
        }
      } else {
        const data = await apiGet<PagedResult<FootwearVariant>>('/catalog/variants?' + query);
        if (current === generation.current) {
          setVariants(data.items);
          setTotal(data.total);
        }
      }
    } catch (e) {
      if (current === generation.current) {
        if (e instanceof ApiError && e.code === 'unauthorized') onUnauthorized();
        else setError(e instanceof Error ? e.message : 'No fue posible consultar los artículos');
      }
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [branch, company, mode, onUnauthorized, page, search]);
  const invalidate = useCallback(() => {
    generation.current += 1;
  }, []);
  useEffect(() => {
    void load();
    return invalidate;
  }, [load, invalidate]);
  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver al inicio"
          onPress={onBack}
          style={styles.back}
        >
          <Text style={styles.backText}>‹ Volver al inicio</Text>
        </Pressable>
        <Text style={styles.heading}>
          {mode === 'stock' ? 'Existencias por sucursal' : 'Calzado y variantes'}
        </Text>
        <Text style={styles.subtitle}>
          {mode === 'stock'
            ? 'Consulta existencias y alertas por talla y color.'
            : 'Busca modelos, tallas, colores, SKU o códigos de barras.'}
        </Text>
        <View style={styles.card}>
          <Text style={styles.label}>Empresa</Text>
          <View style={styles.choices}>
            {companies.map((c) => (
              <Pressable
                key={c._id}
                accessibilityRole="button"
                accessibilityState={{ selected: company === c._id }}
                onPress={() => {
                  setCompany(c._id);
                  setBranch('');
                  setPage(1);
                }}
                style={[styles.choice, company === c._id && styles.selected]}
              >
                <Text style={styles.choiceText}>{c.name}</Text>
              </Pressable>
            ))}
          </View>
          {mode === 'stock' && (
            <>
              <Text style={styles.label}>Sucursal</Text>
              <View style={styles.choices}>
                {branches
                  .filter((b) => b.companyId === company)
                  .map((b) => (
                    <Pressable
                      key={b._id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: branch === b._id }}
                      onPress={() => {
                        setBranch(b._id);
                        setPage(1);
                      }}
                      style={[styles.choice, branch === b._id && styles.selected]}
                    >
                      <Text style={styles.choiceText}>{b.name}</Text>
                    </Pressable>
                  ))}
              </View>
            </>
          )}
          <Text style={styles.label}>Buscar artículo o código</Text>
          <TextInput
            accessibilityLabel="Buscar artículo o código"
            value={q}
            onChangeText={setQ}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => {
              setSearch(q);
              setPage(1);
            }}
            style={styles.input}
          />
          <View style={styles.choices}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSearch(q);
                setPage(1);
              }}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Buscar</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={loading}
              onPress={() => void load()}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Actualizar</Text>
            </Pressable>
          </View>
        </View>
        {loading && (
          <ActivityIndicator accessibilityLabel="Cargando artículos" color="#19c6c2" size="large" />
        )}
        {error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        )}
        {!company || (mode === 'stock' && !branch) ? (
          <Text style={styles.subtitle}>
            Selecciona empresa{mode === 'stock' ? ' y sucursal' : ''}.
          </Text>
        ) : (
          <Text style={styles.subtitle}>
            {total} artículos · Página {page}
          </Text>
        )}
        {stock.map((item, index) => (
          <View key={item.variantId ?? item.productId ?? String(index)} style={styles.card}>
            <Text style={styles.title}>{item.label}</Text>
            <Text style={styles.detail}>SKU: {item.sku}</Text>
            <Text style={styles.quantity}>{item.quantity} unidades</Text>
            <Text style={item.quantity <= item.minStock ? styles.warning : styles.detail}>
              {item.quantity <= item.minStock ? 'Stock bajo · ' : ''}Mínimo: {item.minStock}
            </Text>
            {!item.isActive && <Text style={styles.warning}>Inactivo · conserva existencias</Text>}
          </View>
        ))}
        {variants.map((item) => (
          <View key={item._id} style={styles.card}>
            <Text style={styles.title}>{item.productId?.name ?? 'Modelo no disponible'}</Text>
            <Text style={styles.detail}>
              {item.productId?.brand} · {item.sizeSystem} {item.size} · {item.color}
            </Text>
            <Text style={styles.detail}>
              SKU: {item.sku}
              {item.barcode ? ' · Código: ' + item.barcode : ''}
            </Text>
            <Text style={styles.quantity}>$ {item.price.toFixed(2)}</Text>
            {!item.productId?.isActive && <Text style={styles.warning}>Modelo inactivo</Text>}
          </View>
        ))}
        {!loading && company && (mode === 'catalog' || branch) && !total && !error && (
          <Text style={styles.subtitle}>No hay coincidencias.</Text>
        )}
        <View style={styles.choices}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: page <= 1 || loading }}
            disabled={page <= 1 || loading}
            onPress={() => setPage((p) => p - 1)}
            style={[styles.button, (page <= 1 || loading) && styles.disabled]}
          >
            <Text style={styles.buttonText}>Anterior</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: page * 25 >= total || loading }}
            disabled={page * 25 >= total || loading}
            onPress={() => setPage((p) => p + 1)}
            style={[styles.button, (page * 25 >= total || loading) && styles.disabled]}
          >
            <Text style={styles.buttonText}>Siguiente</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
};
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#101c35' },
  content: { padding: 24, paddingTop: 56, gap: 16, paddingBottom: 48 },
  heading: { fontSize: 28, fontWeight: '800', color: '#fff' },
  subtitle: { fontSize: 14, lineHeight: 21, color: '#c5d4eb' },
  back: { minHeight: 44, justifyContent: 'center' },
  backText: { color: '#6fe4de', fontWeight: '700' },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 18, gap: 10 },
  label: { fontSize: 13, fontWeight: '700', color: '#243b6a' },
  choices: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  choice: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: '#cbd7e8',
    padding: 12,
    borderRadius: 9,
    justifyContent: 'center',
  },
  selected: { backgroundColor: '#e2f5f3', borderColor: '#08785d' },
  choiceText: { color: '#101c35', fontSize: 14 },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: '#cbd7e8',
    padding: 12,
    borderRadius: 9,
    color: '#101c35',
    backgroundColor: '#fff',
  },
  button: {
    minHeight: 44,
    backgroundColor: '#1677ff',
    padding: 12,
    borderRadius: 9,
    justifyContent: 'center',
  },
  buttonText: { color: '#fff', fontWeight: '700' },
  disabled: { opacity: 0.4 },
  title: { fontSize: 17, fontWeight: '700', color: '#101c35' },
  detail: { fontSize: 14, lineHeight: 21, color: '#526684' },
  quantity: { fontSize: 22, fontWeight: '800', color: '#174b8a' },
  warning: { fontSize: 14, color: '#9a6700', fontWeight: '700' },
  error: { color: '#fff', backgroundColor: '#a51b32', padding: 14, borderRadius: 9 },
});
