// Kit visual móvil de JAFORA: mismos tokens que la Web (tinta, verde azulado, neutros fríos),
// objetivos táctiles ≥ 44 px y textos en español natural.
import type { ReactNode } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

export const c = {
  ink: '#0F1D33',
  primary: '#0B6F78',
  primarySoft: '#E6F4F4',
  bg: '#F5F7FA',
  surface: '#FFFFFF',
  surface2: '#F8FAFC',
  surface3: '#EEF2F6',
  border: '#E3E8EF',
  borderStrong: '#CDD5DF',
  text: '#121A26',
  text2: '#435064',
  text3: '#667387',
  success: '#11744A',
  successBg: '#E8F6EE',
  warning: '#8A5A00',
  warningBg: '#FFF6E0',
  danger: '#B42318',
  dangerBg: '#FDECEA',
  info: '#1D5FD6',
  infoBg: '#EAF1FD',
  chart: '#00909A',
};
const mxn = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
export const money = (n: number | undefined | null) => mxn.format(Number(n ?? 0));
export const folio = (id: string) => id.slice(-6).toUpperCase();
export const dateTime = (v: string) =>
  new Date(v).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
export const statusText: Record<string, [string, 'success' | 'danger' | 'warning' | 'info' | 'neutral']> = {
  completed: ['Completada', 'success'],
  cancelled: ['Cancelada', 'danger'],
  ordered: ['Pendiente', 'warning'],
  partial: ['Parcial', 'info'],
  received: ['Recibida', 'success'],
};

export const H1 = ({ children }: { children: ReactNode }) => (
  <Text accessibilityRole="header" style={s.h1}>
    {children}
  </Text>
);
export const H2 = ({ children }: { children: ReactNode }) => (
  <Text accessibilityRole="header" style={s.h2}>
    {children}
  </Text>
);
export const Muted = ({ children, style }: { children: ReactNode; style?: object }) => <Text style={[s.muted, style]}>{children}</Text>;

export const Card = ({ children, style, title, right }: { children: ReactNode; style?: StyleProp<ViewStyle>; title?: string; right?: ReactNode }) => (
  <View style={[s.card, style]}>
    {title ? (
      <View style={s.cardHead}>
        <H2>{title}</H2>
        {right}
      </View>
    ) : null}
    {children}
  </View>
);

export const Button = ({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
  style,
  ...rest
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  icon?: string;
  style?: StyleProp<ViewStyle>;
} & Omit<PressableProps, 'onPress' | 'style'>) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
    disabled={disabled || loading}
    onPress={onPress}
    android_ripple={{ color: variant === 'primary' ? '#095C64' : '#E3E8EF' }}
    style={({ pressed }) => [s.btn, btnVariant[variant], (disabled || loading) && s.disabled, pressed && s.pressed, style]}
    {...rest}
  >
    {loading ? <ActivityIndicator color={variant === 'primary' ? '#fff' : c.primary} /> : null}
    <Text style={[s.btnText, btnTextVariant[variant]]}>
      {icon ? icon + '  ' : ''}
      {label}
    </Text>
  </Pressable>
);

export const Chip = ({ label, active, onPress, count }: { label: string; active?: boolean; onPress: () => void; count?: number }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ selected: !!active }}
    onPress={onPress}
    style={[s.chip, active && s.chipActive]}
    hitSlop={4}
  >
    <Text style={[s.chipText, active && s.chipTextActive]}>
      {label}
      {count !== undefined ? ' (' + count + ')' : ''}
    </Text>
  </Pressable>
);

export const Badge = ({ label, tone = 'neutral' }: { label: string; tone?: 'success' | 'danger' | 'warning' | 'info' | 'neutral' }) => {
  const map = {
    success: [c.successBg, c.success],
    danger: [c.dangerBg, c.danger],
    warning: [c.warningBg, c.warning],
    info: [c.infoBg, c.info],
    neutral: [c.surface3, c.text2],
  } as const;
  return (
    <View style={[s.badge, { backgroundColor: map[tone][0] }]}>
      <Text style={[s.badgeText, { color: map[tone][1] }]}>● {label}</Text>
    </View>
  );
};

export const Field = ({ label, ...props }: { label: string } & TextInputProps) => (
  <View style={{ marginBottom: 14 }}>
    <Text style={s.label}>{label}</Text>
    <TextInput accessibilityLabel={label} placeholderTextColor="#8C97A8" style={s.input} {...props} />
  </View>
);

export const Search = (props: TextInputProps & { label: string }) => (
  <View style={s.search}>
    <Text style={{ color: c.text3, fontSize: 16 }}>⌕</Text>
    <TextInput
      accessibilityLabel={props.label}
      placeholderTextColor="#8C97A8"
      style={s.searchInput}
      autoCapitalize="none"
      autoCorrect={false}
      returnKeyType="search"
      {...props}
    />
  </View>
);

export const Notice = ({ tone = 'info', text, action }: { tone?: 'info' | 'error' | 'success' | 'warning'; text: string; action?: { label: string; onPress: () => void } }) => {
  const bg = { info: c.infoBg, error: c.dangerBg, success: c.successBg, warning: c.warningBg }[tone];
  const fg = { info: c.info, error: c.danger, success: c.success, warning: c.warning }[tone];
  return (
    <View accessibilityRole={tone === 'error' ? 'alert' : 'text'} style={[s.notice, { backgroundColor: bg }]}>
      <Text style={[s.noticeText, { color: tone === 'info' ? c.text : fg }]}>{text}</Text>
      {action ? (
        <Pressable accessibilityRole="button" onPress={action.onPress} hitSlop={8}>
          <Text style={{ color: fg, fontWeight: '800' }}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

export const Empty = ({ title, text }: { title: string; text?: string }) => (
  <View style={s.empty}>
    <Text style={{ fontSize: 26, color: c.text3 }}>◌</Text>
    <Text style={s.emptyTitle}>{title}</Text>
    {text ? <Text style={[s.muted, { textAlign: 'center' }]}>{text}</Text> : null}
  </View>
);

export const Loading = ({ label = 'Cargando…' }: { label?: string }) => (
  <View style={s.loading} accessibilityLiveRegion="polite">
    <ActivityIndicator color={c.primary} />
    <Text style={s.muted}>{label}</Text>
  </View>
);

export const Kpi = ({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) => (
  <View style={s.kpi} accessible accessibilityLabel={label + ': ' + value + (hint ? '. ' + hint : '')}>
    <Text style={s.kpiLabel}>{label}</Text>
    <Text style={[s.kpiValue, tone ? { color: tone } : null]} adjustsFontSizeToFit numberOfLines={1}>
      {value}
    </Text>
    {hint ? <Text style={s.kpiHint}>{hint}</Text> : null}
  </View>
);

/** «1 par» / «3 pares». */
export const pairs = (n: number) => n + (n === 1 ? ' par' : ' pares');
export const ListRow = ({
  title,
  subtitle,
  left,
  right,
  onPress,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
}) => {
  const body = (
    <>
      {left ? <View style={{ marginRight: 12 }}>{left}</View> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={s.rowSub} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {onPress ? <Text style={{ color: c.text3, fontSize: 18, marginLeft: 6 }}>›</Text> : null}
    </>
  );
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title + (subtitle ? '. ' + subtitle : '')}
      onPress={onPress}
      android_ripple={{ color: c.surface3 }}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: c.surface2 }]}
    >
      {body}
    </Pressable>
  ) : (
    <View style={s.row}>{body}</View>
  );
};

const btnVariant = { primary: { backgroundColor: c.primary, borderColor: c.primary }, secondary: { backgroundColor: c.surface, borderColor: c.borderStrong }, ghost: { backgroundColor: 'transparent', borderColor: 'transparent' }, danger: { backgroundColor: c.surface, borderColor: '#F5B8B1' } };
const btnTextVariant = { primary: { color: '#fff' }, secondary: { color: c.text }, ghost: { color: c.primary }, danger: { color: c.danger } };
export const s = StyleSheet.create({
  h1: { fontSize: 22, fontWeight: '800', color: c.text, letterSpacing: -0.3 },
  h2: { fontSize: 15, fontWeight: '800', color: c.text },
  muted: { color: c.text3, fontSize: 13, lineHeight: 18 },
  card: { backgroundColor: c.surface, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 14, marginBottom: 12 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  btn: { minHeight: 48, borderRadius: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1 },
  btn_primary: { backgroundColor: c.primary, borderColor: c.primary },
  btn_secondary: { backgroundColor: c.surface, borderColor: c.borderStrong },
  btn_ghost: { backgroundColor: 'transparent', borderColor: 'transparent' },
  btn_danger: { backgroundColor: c.surface, borderColor: '#F5B8B1' },
  btnText: { fontSize: 15, fontWeight: '800' },
  btnText_primary: { color: '#fff' },
  btnText_secondary: { color: c.text },
  btnText_ghost: { color: c.primary },
  btnText_danger: { color: c.danger },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
  chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.surface, justifyContent: 'center', marginRight: 8 },
  chipActive: { backgroundColor: c.primarySoft, borderColor: c.primary },
  chipText: { fontSize: 13, fontWeight: '700', color: c.text2 },
  chipTextActive: { color: '#074B52' },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  badgeText: { fontSize: 11, fontWeight: '800' },
  label: { fontSize: 13, fontWeight: '700', color: c.text2, marginBottom: 6 },
  input: { minHeight: 48, borderWidth: 1, borderColor: c.borderStrong, borderRadius: 10, paddingHorizontal: 14, backgroundColor: c.surface, color: c.text, fontSize: 15 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 46, borderWidth: 1, borderColor: c.borderStrong, borderRadius: 10, paddingHorizontal: 12, backgroundColor: c.surface, marginBottom: 10 },
  searchInput: { flex: 1, color: c.text, fontSize: 15, minHeight: 44 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, padding: 12, marginBottom: 12 },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 18 },
  empty: { alignItems: 'center', paddingVertical: 28, gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: c.text },
  loading: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 16, justifyContent: 'center' },
  kpi: { flexBasis: '48%', flexGrow: 1, backgroundColor: c.surface, borderRadius: 12, borderWidth: 1, borderColor: c.border, padding: 12 },
  kpiLabel: { fontSize: 12, fontWeight: '700', color: c.text3 },
  kpiValue: { fontSize: 20, fontWeight: '800', color: c.text, marginTop: 2 },
  kpiHint: { fontSize: 11, color: c.text3, marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.border },
  rowTitle: { fontSize: 14, fontWeight: '700', color: c.text },
  rowSub: { fontSize: 12, color: c.text3, marginTop: 2 },
});

/** Panel de pantalla completa con márgenes seguros (Android 15+ dibuja de borde a borde y los Modal no heredan los insets). */
export const Sheet = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => (
  <Modal visible animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet" statusBarTranslucent>
    <SafeAreaProvider>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: c.surface }}>
        {children}
      </SafeAreaView>
    </SafeAreaProvider>
  </Modal>
);
