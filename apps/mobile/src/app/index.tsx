import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { modulesFor, type MobileModule } from '../components/moduleNavigation';
import { clearSession, getHealthStatus, login, logout, restoreSession, type MobileUser } from '../lib/api';
import { CatalogScreen } from '../screens/CatalogScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { MoreScreen } from '../screens/MoreScreen';
import { DocumentsScreen } from '../screens/SalesScreen';
import { SellScreen } from '../screens/SellScreen';
import { Button, Notice, c } from '../ui/kit';
import { WorkspaceProvider, useWorkspace } from '../ui/workspace';

export default function App() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}

const Root = () => {
  const [restoring, setRestoring] = useState(true);
  const [user, setUser] = useState<MobileUser | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => {
    restoreSession()
      .then(setUser)
      .catch((error) => {
        setUser(null);
        setMessage(error instanceof Error ? error.message : 'No fue posible restaurar la sesión.');
      })
      .finally(() => setRestoring(false));
  }, []);
  const expire = useCallback(() => {
    setUser(null);
    setMessage('Tu sesión expiró. Inicia sesión nuevamente.');
    void clearSession().catch(() => undefined);
  }, []);
  if (restoring)
    return (
      <SafeAreaView style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
        <StatusBar style="dark" />
        <Logo />
        <ActivityIndicator color={c.primary} style={{ marginTop: 18 }} />
        <Text style={{ color: c.text3, marginTop: 8 }}>Restaurando sesión segura…</Text>
      </SafeAreaView>
    );
  if (!user) return <LoginScreen initialMessage={message} onLogin={(u) => { setMessage(''); setUser(u); }} />;
  return (
    <WorkspaceProvider user={user} onUnauthorized={expire}>
      <Shell
        onLoggedOut={(text) => {
          setMessage(text);
          setUser(null);
        }}
      />
    </WorkspaceProvider>
  );
};

const Logo = ({ inverse }: { inverse?: boolean }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessible focusable={false} accessibilityRole="image" accessibilityLabel="JAFORA ERP">
    <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#5FD0D4', fontSize: 24, fontWeight: '900' }}>A</Text>
    </View>
    <View>
      <Text style={{ fontSize: 20, fontWeight: '900', letterSpacing: 2, color: inverse ? '#fff' : c.ink }}>JAFORA</Text>
      <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 4, color: c.primary }}>ERP</Text>
    </View>
  </View>
);

const LoginScreen = ({ onLogin, initialMessage }: { onLogin: (u: MobileUser) => void; initialMessage: string }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState(initialMessage);
  const [loading, setLoading] = useState(false);
  // Si el ingreso tarda, el servidor gratuito puede estar despertando: se explica en vez de parecer colgado.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, [loading]);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const submit = async () => {
    const normalized = email.trim();
    if (!normalized || !password) return setMessage('Ingresa tu correo electrónico y contraseña.');
    if (!/^\S+@\S+\.\S+$/.test(normalized)) return setMessage('Ingresa un correo electrónico válido.');
    setLoading(true);
    setMessage('');
    try {
      const u = await login(normalized, password);
      setPassword('');
      onLogin(u);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.surface }}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 24, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
          <Logo />
          <Text accessibilityRole="header" style={{ fontSize: 26, fontWeight: '800', color: c.text, marginTop: 32 }}>
            Iniciar sesión
          </Text>
          <Text style={{ color: c.text3, fontSize: 14, marginTop: 4, marginBottom: 24 }}>Consulta tu tienda y vende desde el piso de venta.</Text>
          <Text style={label}>Correo electrónico</Text>
          <TextInput
            accessibilityLabel="Correo electrónico"
            style={input}
            value={email}
            onChangeText={(v) => {
              setEmail(v);
              setMessage('');
            }}
            placeholder="usuario@empresa.com"
            placeholderTextColor="#8C97A8"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="emailAddress"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <Text style={[label, { marginTop: 14 }]}>Contraseña</Text>
          <View style={[input, { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 0 }]}>
            <TextInput
              ref={passwordRef}
              accessibilityLabel="Contraseña"
              style={{ flex: 1, paddingHorizontal: 14, color: c.text, fontSize: 15, minHeight: 48 }}
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                setMessage('');
              }}
              secureTextEntry={!show}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={() => void submit()}
            />
            <Pressable accessibilityRole="button" accessibilityLabel={show ? 'Ocultar contraseña' : 'Mostrar contraseña'} onPress={() => setShow((s) => !s)} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 14 }}>
              <Text style={{ color: c.primary, fontWeight: '800' }}>{show ? 'Ocultar' : 'Mostrar'}</Text>
            </Pressable>
          </View>
          <View style={{ height: 16 }} />
          {message ? <Notice tone="error" text={message} /> : null}
          {slow ? <Notice tone="info" text="Conectando con el servidor de JAFORA… Si estaba en reposo puede tardar hasta un minuto." /> : null}
          <Button label={loading ? 'Ingresando…' : 'Ingresar a JAFORA'} onPress={() => void submit()} loading={loading} />
          <Text style={{ color: c.text3, fontSize: 12, textAlign: 'center', marginTop: 18 }}>¿Olvidaste tu contraseña? Recupérala desde JAFORA Web.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};
const label = { fontSize: 13, fontWeight: '700' as const, color: c.text2, marginBottom: 6 };
const input = { minHeight: 50, borderWidth: 1, borderColor: c.borderStrong, borderRadius: 10, paddingHorizontal: 14, backgroundColor: c.surface, color: c.text, fontSize: 15 };

const Shell = ({ onLoggedOut }: { onLoggedOut: (message: string) => void }) => {
  const ws = useWorkspace();
  const tabs = modulesFor(ws.user).filter((m) => m.group === 'Principal');
  const [tab, setTab] = useState<MobileModule['key']>('home');
  const [loggingOut, setLoggingOut] = useState(false);
  const doLogout = async () => {
    setLoggingOut(true);
    try {
      const result = await logout();
      onLoggedOut(result.revoked ? 'Sesión cerrada.' : 'Sesión local cerrada. No se pudo confirmar el cierre en el servidor; verifica tu conexión.');
    } catch {
      onLoggedOut('No fue posible limpiar el almacenamiento de la sesión. Reintenta el cierre.');
    } finally {
      setLoggingOut(false);
    }
  };
  const retry = () => {
    getHealthStatus()
      .then(() => {
        ws.setOffline(false);
        void ws.reload();
      })
      .catch(() => ws.setOffline(true));
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      {ws.offline ? (
        <View style={{ paddingHorizontal: 12, paddingTop: 8 }}>
          <Notice tone="warning" text="Sin conexión con JAFORA. Los datos mostrados pueden no estar actualizados." action={{ label: 'Reintentar', onPress: retry }} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        {tab === 'home' && <HomeScreen go={(k) => setTab(k)} />}
        {tab === 'sell' && <SellScreen />}
        {tab === 'catalog' && <CatalogScreen />}
        {tab === 'sales' && <DocumentsScreen kind="sale" />}
        {tab === 'more' && <MoreScreen onLogout={() => void doLogout()} loggingOut={loggingOut} />}
      </View>
      <SafeAreaView edges={['bottom']} style={{ backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border }}>
        <View style={{ flexDirection: 'row' }} accessibilityRole="tablist">
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <Pressable
                key={t.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t.name}
                onPress={() => setTab(t.key)}
                style={{ flex: 1, minHeight: 58, alignItems: 'center', justifyContent: 'center', gap: 2 }}
              >
                <Text style={{ fontSize: 18, color: active ? c.primary : c.text3 }}>{t.icon}</Text>
                <Text style={{ fontSize: 11, fontWeight: '700', color: active ? c.primary : c.text3 }}>{t.name}</Text>
              </Pressable>
            );
          })}
        </View>
      </SafeAreaView>
    </SafeAreaView>
  );
};
