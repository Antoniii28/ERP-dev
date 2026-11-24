import { Pressable, Text, View, StyleSheet } from 'react-native';
import { mobileModules } from './moduleNavigation';
export const ModuleMenu = ({
  modules,
  onOpen,
}: {
  modules: string[];
  onOpen: (name: string) => void;
}) => {
  const available = mobileModules.filter((m) => modules.includes(m.name));
  return (
    <View>
      {[...new Set(available.map((m) => m.group))].map((group) => (
        <View key={group} style={styles.group}>
          <Text accessibilityRole="header" style={styles.heading}>
            {group}
          </Text>
          {available
            .filter((m) => m.group === group)
            .map((m) => (
              <Pressable
                key={m.name}
                accessibilityRole="button"
                accessibilityLabel={m.name + '. ' + m.detail}
                hitSlop={4}
                android_ripple={{ color: '#cdeae7' }}
                onPress={() => onOpen(m.name)}
                style={({ pressed }) => [styles.item, pressed && styles.pressed]}
              >
                <View style={styles.copy}>
                  <Text style={styles.title}>{m.name}</Text>
                  <Text style={styles.detail}>{m.detail}</Text>
                </View>
                <Text style={styles.arrow} accessibilityElementsHidden>
                  ›
                </Text>
              </Pressable>
            ))}
        </View>
      ))}
    </View>
  );
};
const styles = StyleSheet.create({
  group: { marginBottom: 18 },
  heading: {
    color: '#426473',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 10,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  item: {
    minHeight: 72,
    backgroundColor: '#f0f7f7',
    borderWidth: 1,
    borderColor: '#d6e9e8',
    borderRadius: 12,
    padding: 16,
    marginBottom: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  copy: { flex: 1 },
  title: { color: '#133d49', fontSize: 15, fontWeight: '700' },
  detail: { color: '#617c85', fontSize: 12, marginTop: 5, lineHeight: 18 },
  arrow: { color: '#157a7e', fontSize: 25 },
  pressed: { opacity: 0.7 },
});
