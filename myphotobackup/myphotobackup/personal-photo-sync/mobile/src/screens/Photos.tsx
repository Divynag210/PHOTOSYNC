import { Image } from 'expo-image'
import { useKeepAwake } from 'expo-keep-awake'
import { presentPermissionsPicker } from 'expo-media-library'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { type DateNode, describeCounts, groupByDate, type MediaItem } from '../lib/dates'
import { type CheckState, checkState, EVERYTHING, selectedItems, selectedTotals, type Selection, toggle } from '../lib/selection'
import { describeResult, type Progress, sync } from '../lib/sync'
import { type Access, loadLibrary, photoAccess } from '../media'
import { loadSelection, saveSelection } from '../storage'
import { Button, colors, text } from '../ui'
import { sendFile } from '../upload'
import type { Link } from '../useConnection'

const COLUMNS = 4

interface Backup {
  cancelled: boolean
  cancelFile?: () => void
}

type Row = { key: string; node: DateNode; label: string } | { key: string; thumbs: DateNode[] }

export function Photos({ link }: { link: Link }) {
  const [access, setAccess] = useState<Access | null>(null)
  const [items, setItems] = useState<MediaItem[] | null>(null)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [result, setResult] = useState<string | null>(null)
  /** Set while a backup runs; Cancel stops the file being sent and the ones after it. */
  const backup = useRef<Backup | null>(null)
  const size = useWindowDimensions().width / COLUMNS

  const refresh = useCallback(async (ask: boolean) => {
    try {
      const next = await photoAccess(ask)
      setAccess(next)
      if (next !== 'none') setItems(await loadLibrary())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    void loadSelection().then(setSelection)
    void refresh(true)
    // New pictures and changed permissions are picked up on return to the app.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh(false)
    })
    return () => subscription.remove()
  }, [refresh])

  const tree = useMemo(() => groupByDate(items ?? []), [items])

  // Every photo, newest first, under its month and day.
  const rows = useMemo(() => {
    const list: Row[] = []
    const addDay = (day: DateNode, label: string) => {
      list.push({ key: day.key, node: day, label })
      for (let i = 0; i < day.children.length; i += COLUMNS) {
        list.push({ key: `${day.key}#${i}`, thumbs: day.children.slice(i, i + COLUMNS) })
      }
    }
    for (const year of tree) {
      if (year.level === 'day') {
        addDay(year, year.label) // Files without a date.
        continue
      }
      for (const month of year.children) {
        list.push({ key: month.key, node: month, label: `${month.label} ${year.label}` })
        month.children.forEach((day) => addDay(day, day.label))
      }
    }
    return list
  }, [tree])

  function change(next: Selection) {
    setSelection(next)
    saveSelection(next).catch(() => setError('Your selection could not be saved.'))
  }

  async function backUp() {
    const connection = link.connection
    if (backup.current || !selection || !connection) return
    const mine: Backup = { cancelled: false }
    backup.current = mine
    setResult(null)
    try {
      const files = selectedItems(selection, tree)
      setProgress({ done: 0, total: files.length, sent: 0, skipped: 0, failed: 0 })
      const outcome = await sync(
        files,
        (file) => sendFile(connection, file, (cancel) => (mine.cancelFile = cancel)),
        setProgress,
        () => mine.cancelled,
      )
      setResult([describeResult(outcome), outcome.problem].filter(Boolean).join('\n'))
      // Everything arrived, so start the next selection empty.
      if (!outcome.stopped && !outcome.failed && outcome.done === outcome.total) change(new Set())
    } catch (e) {
      setResult(e instanceof Error ? e.message : String(e))
    } finally {
      setProgress(null)
      backup.current = null
      void link.check()
    }
  }

  if (access === 'none') {
    return (
      <View style={styles.center}>
        <Text style={text.body}>Photo Sync needs access to your photos and videos to back them up.</Text>
        <Button primary title="Allow access" onPress={() => void refresh(true)} />
        <Button title="Open settings" onPress={() => void Linking.openSettings()} />
      </View>
    )
  }
  if (error && !items) {
    return (
      <View style={styles.center}>
        <Text style={text.warning}>{error}</Text>
        <Button title="Try again" onPress={() => void refresh(true)} />
      </View>
    )
  }
  if (!items || !selection) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={text.muted}>Reading your library…</Text>
      </View>
    )
  }

  const chosen = selectedTotals(selection, tree)
  const everything = selection.has(EVERYTHING)
  const count = chosen.photos + chosen.videos

  return (
    <View style={{ flex: 1 }}>
      {access === 'limited' && (
        <View style={styles.notice}>
          <Text style={[text.muted, { flex: 1 }]}>Only the items you allowed are shown.</Text>
          <Button
            title="Change"
            onPress={() => void presentPermissionsPicker(['photo', 'video']).then(() => refresh(false))}
          />
        </View>
      )}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: everything }}
        style={styles.row}
        onPress={() => change(new Set(everything ? [] : [EVERYTHING]))}
      >
        <Check state={everything ? 'all' : 'none'} />
        <Text style={text.body}>Select all</Text>
      </Pressable>
      <FlatList
        data={rows}
        keyExtractor={(row) => row.key}
        ListEmptyComponent={<Text style={[text.muted, styles.center]}>No photos or videos found.</Text>}
        renderItem={({ item: row }) =>
          'thumbs' in row ? (
            <View style={{ flexDirection: 'row' }}>
              {row.thumbs.map((photo) => {
                const thumb = photo.items[0]!
                const picked = checkState(selection, photo) === 'all'
                return (
                  <Pressable
                    key={photo.key}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: picked }}
                    accessibilityLabel={thumb.filename}
                    style={{ width: size, height: size, padding: 1 }}
                    onPress={() => change(toggle(selection, tree, photo))}
                  >
                    <Image
                      source={{ uri: thumb.id }}
                      recyclingKey={thumb.id}
                      style={{ flex: 1, backgroundColor: colors.soft, opacity: picked ? 0.65 : 1 }}
                      contentFit="cover"
                    />
                    <View style={styles.mark}>
                      <Check state={picked ? 'all' : 'none'} />
                    </View>
                    {thumb.video && <Text style={styles.play}>▶</Text>}
                  </Pressable>
                )
              })}
            </View>
          ) : (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: checkState(selection, row.node) === 'all' }}
              style={styles.row}
              onPress={() => change(toggle(selection, tree, row.node))}
            >
              <Check state={checkState(selection, row.node)} />
              <Text style={[text.body, { flex: 1 }, row.node.level === 'month' && { fontWeight: '700' }]}>{row.label}</Text>
              <Text style={text.muted}>{describeCounts(row.node.photos, row.node.videos)}</Text>
            </Pressable>
          )
        }
      />
      <View style={styles.footer}>
        {progress ? (
          <>
            <KeepAwake />
            <Text style={text.body}>
              Sending… {progress.done} of {progress.total}. Keep the app open.
            </Text>
            <Button
              title="Cancel"
              onPress={() => {
                if (!backup.current) return
                backup.current.cancelled = true
                backup.current.cancelFile?.()
              }}
            />
          </>
        ) : (
          <>
            {result && <Text style={text.muted}>{result}</Text>}
            {error && <Text style={text.warning}>{error}</Text>}
            <Text style={text.body}>
              {count ? `Selected: ${describeCounts(chosen.photos, chosen.videos)}` : 'Tap photos to select them'}
            </Text>
            {count > 0 &&
              (link.status === 'connected' ? (
                <Button primary title={`Send ${count} to PC`} onPress={() => void backUp()} />
              ) : (
                <Text style={text.warning}>Connect to your PC to send. See the status at the top.</Text>
              ))}
          </>
        )}
      </View>
    </View>
  )
}

/** Holds the screen on while mounted: Android and iOS stop transfers soon after it locks. */
function KeepAwake() {
  useKeepAwake()
  return null
}

function Check({ state }: { state: CheckState }) {
  return (
    <View style={[styles.box, state !== 'none' && styles.boxOn]}>
      <Text style={styles.tick}>{state === 'all' ? '✓' : state === 'some' ? '–' : ''}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, textAlign: 'center' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: colors.soft },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  tick: { color: '#fff', fontWeight: '700', lineHeight: 20 },
  mark: { position: 'absolute', left: 6, top: 6, backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 6 },
  play: { position: 'absolute', right: 6, bottom: 4, color: '#fff', textShadowColor: '#000', textShadowRadius: 4 },
  footer: { padding: 16, gap: 2, borderTopWidth: 1, borderColor: colors.line },
})
