import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Device from 'expo-device'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, BackHandler, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { ApiError, type Manifest, request } from '../lib/api'
import { parseOffer, type PairingOffer } from '../lib/offer'
import { Cancelled, pair } from '../lib/pairing'
import { clientUuid } from '../storage'
import { Button, colors, text } from '../ui'
import type { Link } from '../useConnection'

type Step = { name: 'idle' } | { name: 'scan' } | { name: 'type' } | { name: 'waiting'; code: string | null }

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Pairing, and what the PC currently holds for this phone. `visible` turns the camera off on other tabs. */
export function Computer({ link, visible }: { link: Link; visible: boolean }) {
  const { connection, status, setConnection } = link
  const [step, setStep] = useState<Step>({ name: 'idle' })
  const [backedUp, setBackedUp] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [camera, askCamera] = useCameraPermissions()
  /** Set while a pairing is running; a new attempt or Cancel replaces it. */
  const attempt = useRef<object | null>(null)

  // What the PC holds for this phone, refreshed when the tab is opened or the PC comes back.
  useEffect(() => {
    if (!visible || !connection || status !== 'connected') return
    request<Manifest>(connection.url, '/device/manifest', { token: connection.token }).then(
      (manifest) => setBackedUp(manifest.groups.reduce((sum, year) => sum + year.count, 0)),
      () => setBackedUp(null),
    )
  }, [visible, status, connection])

  const cancel = useCallback(() => {
    attempt.current = null
    setStep({ name: 'idle' })
  }, [])

  useEffect(() => {
    if (!visible || step.name === 'idle') return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      cancel()
      return true
    })
    return () => subscription.remove()
  }, [visible, step.name, cancel])

  async function start(offer: PairingOffer) {
    // The camera reports the same code many times a second.
    if (attempt.current) return
    const mine = {}
    attempt.current = mine
    const current = () => attempt.current === mine
    setTyped('')
    setError(null)
    setStep({ name: 'waiting', code: null })
    try {
      const paired = await pair(
        offer,
        {
          device_name: (Device.deviceName || Device.modelName || 'Phone').slice(0, 80),
          platform: Platform.OS === 'ios' ? 'ios' : 'android',
          client_uuid: await clientUuid(),
        },
        (code) => current() && setStep({ name: 'waiting', code }),
        () => !current(),
      )
      await setConnection(paired)
      setBackedUp(null)
      setStep({ name: 'idle' })
    } catch (e) {
      if (!(e instanceof Cancelled) && current()) {
        setError(message(e))
        setStep({ name: 'idle' })
      }
    } finally {
      if (current()) attempt.current = null
    }
  }

  function read(data: string) {
    const offer = parseOffer(data)
    if (offer) void start(offer)
    else setError('That is not a Photo Sync pairing code.')
  }

  async function scan() {
    setError(null)
    const permission = camera?.granted ? camera : await askCamera()
    if (permission.granted) setStep({ name: 'scan' })
    else if (!permission.canAskAgain) await Linking.openSettings()
    else setError('The camera is needed to scan the code. You can type it instead.')
  }

  function unpair() {
    Alert.alert('Unpair this phone?', 'Files already on the PC are kept.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Unpair',
        style: 'destructive',
        onPress: async () => {
          let told = true
          try {
            await request(connection!.url, '/device/token', { method: 'DELETE', token: connection!.token })
          } catch (e) {
            told = e instanceof ApiError && e.status === 401
          }
          await setConnection(null)
          setError(told ? null : 'The PC could not be told. Also revoke this phone under Device Management there.')
        },
      },
    ])
  }

  if (status === 'loading') return null

  if (step.name === 'scan') {
    return (
      <View style={{ flex: 1 }}>
        {visible && (
          <CameraView
            style={{ flex: 1 }}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => read(data)}
          />
        )}
        <View style={styles.page}>
          <Text style={text.body}>Point the camera at the code on the PC.</Text>
          {error && <Text style={text.warning}>{error}</Text>}
          <Button title="Cancel" onPress={cancel} />
        </View>
      </View>
    )
  }

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {step.name === 'waiting' ? (
        <>
          <Text style={text.title}>{step.code ? 'Confirm on your PC' : 'Contacting your PC…'}</Text>
          {step.code && (
            <>
              <Text style={text.body}>Approve on the PC only if it shows the same number:</Text>
              <Text style={styles.code}>{step.code}</Text>
            </>
          )}
          <Button title="Cancel" onPress={cancel} />
        </>
      ) : step.name === 'type' ? (
        <>
          <Text style={text.title}>Enter the pairing code</Text>
          <Text style={text.muted}>On the PC choose “Copy pairing code”, then paste the whole text here.</Text>
          <TextInput
            style={styles.input}
            value={typed}
            onChangeText={setTyped}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Pairing code"
          />
          {error && <Text style={text.warning}>{error}</Text>}
          <Button primary title="Pair" onPress={() => read(typed)} />
          <Button title="Cancel" onPress={cancel} />
        </>
      ) : connection ? (
        <>
          <Text style={text.title}>Paired with your PC</Text>
          <Text style={text.body}>This phone: {connection.device.name}</Text>
          <Text style={text.muted}>You only need to pair once.</Text>
          <Text style={text.muted}>{connection.url}</Text>
          {backedUp !== null && (
            <Text style={text.body}>
              {backedUp} {backedUp === 1 ? 'file' : 'files'} from this phone on the PC.
            </Text>
          )}
          {error && <Text style={text.warning}>{error}</Text>}
          <Button title="Search for the PC" onPress={() => void link.check()} />
          <Button title="Pair again" onPress={() => void scan()} />
          <Button danger title="Unpair" onPress={unpair} />
        </>
      ) : (
        <>
          <Text style={text.title}>Connect to your PC</Text>
          <Text style={text.body}>
            In Photo Sync on the PC, open QR Code Pairing and choose “Show pairing code”.
          </Text>
          {(error ?? link.notice) && <Text style={text.warning}>{error ?? link.notice}</Text>}
          <Button primary title="Scan QR code" onPress={() => void scan()} />
          <Button
            title="Type the code instead"
            onPress={() => {
              setError(null)
              setStep({ name: 'type' })
            }}
          />
        </>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  page: { padding: 24, gap: 14 },
  code: { fontSize: 44, fontWeight: '700', letterSpacing: 8, textAlign: 'center', color: colors.text },
  input: {
    minHeight: 120,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    padding: 12,
    textAlignVertical: 'top',
    color: colors.text,
  },
})
