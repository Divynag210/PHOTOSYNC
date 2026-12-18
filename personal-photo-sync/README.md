# Personal Photo Sync

Back up photos and videos from a phone to a Windows PC over Wi-Fi or a hotspot. No cloud, account or
internet connection.

```
Phone app  ──  same Wi-Fi or hotspot  ──  Windows app  ──  D:\PhotoBackup\<phone>\<year>\<month>\
```

| Folder | Contents |
|---|---|
| `windows/` | Electron + React + TypeScript app. It receives the files itself |
| `mobile/` | React Native (Expo) app for Android and iOS |
| `docs/` | [Connecting](docs/WIFI.md), [Android](docs/ANDROID.md), [iOS](docs/IOS.md), [protocol](docs/API.md) |

## Install on the PC

Double-click `windows\dist\PersonalPhotoSync-Setup-0.1.0.exe`. It installs for
your Windows user and puts **Personal Photo Sync** on the desktop. The installer
is not signed, so Windows may warn you: choose **More info** > **Run anyway**.
If the firewall asks, allow **Private** and **Public** networks (a phone hotspot
is often "Public"). Closing the window keeps the app running in the tray.

To build the installer again after changing the code:

```powershell
cd windows
npm install     # once
npm run dist
```

## Run from source

```powershell
cd windows
npm run dev     # quit the installed app first
```

Then build and install the phone app as described in [docs/ANDROID.md](docs/ANDROID.md).

## Back up

Pair once:

1. Put the phone on the same Wi-Fi or hotspot as the PC.
2. PC: **QR Code Pairing** > **Show pairing code**. Phone: **My PC** > **Scan QR code**, then approve on the PC.

Then, any time:

3. Phone: tap photos, or tick a day or month, on **Photos**.
4. Press **Send to PC**. The bar at the top shows whether the PC is connected.

Files already on the PC are not sent again.

## Limits

- Connections are **not encrypted**. Use a hotspot or a Wi-Fi network you trust.
- Keep the phone app open during a backup. It does not run in the background.
- An interrupted file starts again from the beginning; finished files are not resent.
- USB import and installers are not built.

## Tests

```powershell
cd windows; npm run typecheck; npm test
cd ..\mobile; npm run typecheck; npm test
```
