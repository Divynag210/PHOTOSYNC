# Mobile app

React Native (Expo) app for Android and iOS. It lists the phone's photos and videos by date, pairs with
the PC by QR code and sends the ticked dates to it over Wi-Fi or a hotspot.

| Path | Contents |
|---|---|
| `src/lib/` | Pairing, API client, date grouping, selection and backup order. No native code, so it runs under Node |
| `modules/local-addresses/` | Small Android module: the phone's own addresses, used to find the PC again |
| `src/screens/` | **Photos** and **My PC** |
| `src/media.ts`, `src/upload.ts`, `src/storage.ts` | Photo library, sending a file, Keystore / Keychain |

```powershell
npm test
npm run typecheck
```

Expo Go is not used: build the app as described in [ANDROID.md](../docs/ANDROID.md) or [IOS.md](../docs/IOS.md).
The `android/` and `ios/` folders are generated from `app.json` and are not edited by hand.
