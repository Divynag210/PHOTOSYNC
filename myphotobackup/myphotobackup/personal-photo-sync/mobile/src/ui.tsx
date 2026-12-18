import { Pressable, StyleSheet, Text } from 'react-native'

export const colors = {
  text: '#17202a',
  muted: '#667085',
  line: '#e4e7ec',
  accent: '#2563eb',
  danger: '#b42318',
  background: '#ffffff',
  soft: '#f2f4f7',
}

export function Button(props: { title: string; onPress(): void; primary?: boolean; danger?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onPress}
      style={({ pressed }) => [styles.button, props.primary && styles.primary, pressed && { opacity: 0.7 }]}
    >
      <Text style={[styles.label, props.primary && { color: '#fff' }, props.danger && { color: colors.danger }]}>
        {props.title}
      </Text>
    </Pressable>
  )
}

export const text = StyleSheet.create({
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  body: { fontSize: 16, color: colors.text },
  muted: { fontSize: 14, color: colors.muted },
  warning: { fontSize: 14, color: colors.danger },
})

const styles = StyleSheet.create({
  button: {
    minHeight: 46,
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: colors.accent, borderColor: colors.accent },
  label: { fontSize: 16, fontWeight: '600', color: colors.text },
})
