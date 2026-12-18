import { StatusBar } from 'expo-status-bar'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { Computer } from './src/screens/Computer'
import { Photos } from './src/screens/Photos'
import { colors } from './src/ui'
import { type Status, useConnection } from './src/useConnection'

const TABS = [
  { id: 'photos', title: 'Photos' },
  { id: 'computer', title: 'My PC' },
] as const

const STATUS: Record<Status, [string, string]> = {
  loading: ['', colors.muted],
  unpaired: ['Not connected. Pair with your PC.', colors.muted],
  searching: ['Looking for your PC…', '#b54708'],
  connected: ['Connected to PC', '#067647'],
  offline: ['PC not found. Tap to search again.', colors.danger],
}

export default function App() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('photos')

  const link = useConnection()
  const [label, color] = STATUS[link.status]

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.app}>
        <StatusBar style="dark" />
        <Pressable
          accessibilityRole="button"
          style={styles.status}
          onPress={() => (link.connection ? void link.check() : setTab('computer'))}
        >
          <View style={[styles.dot, { backgroundColor: color }]} />
          <Text style={[styles.statusText, { color }]}>{label}</Text>
        </Pressable>
        {/* Both stay mounted, so switching tabs does not abandon a pairing or reload the library. */}
        <View style={[styles.screen, tab !== 'photos' && styles.hidden]}>
          <Photos link={link} />
        </View>
        <View style={[styles.screen, tab !== 'computer' && styles.hidden]}>
          <Computer link={link} visible={tab === 'computer'} />
        </View>
        <View style={styles.tabs}>
          {TABS.map(({ id, title }) => (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === id }}
              style={styles.tab}
              onPress={() => setTab(id)}
            >
              <Text style={[styles.tabText, tab === id && styles.tabOn]}>{title}</Text>
            </Pressable>
          ))}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.background },
  screen: { flex: 1 },
  hidden: { display: 'none' },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusText: { fontSize: 15, fontWeight: '600' },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderColor: colors.line },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 14 },
  tabText: { fontSize: 15, color: colors.muted, fontWeight: '600' },
  tabOn: { color: colors.accent },
})
