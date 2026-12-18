# Android

Android 7 or newer.

## Build and install

Needs Node.js 22, the Android SDK (`ANDROID_HOME`) and a JDK; the one inside Android Studio works.
Enable USB debugging on the phone and connect it.

```powershell
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
cd mobile
npx expo run:android --variant release
```

A release build carries the app's code, so it runs without the PC's development server. It is signed
with the debug key and is for your own phone only.

The first build downloads the NDK and CMake and can take 20 minutes. The native compile produces very
long file names, so Windows long paths must be enabled (`LongPathsEnabled` = 1 under
`HKLM\SYSTEM\CurrentControlSet\Control\FileSystem`). Without it, ninja fails with `Filename longer than
260 characters`.

If Gradle reports `PKIX path building failed`, something on the network (usually antivirus HTTPS
scanning) re-signs connections with a certificate that Windows trusts and Java does not. Give the
build its own copy of Java's trust list with that root added (Norton shown; change the name to match):

```powershell
$dir = "$env:LOCALAPPDATA\PersonalPhotoSync\java"
New-Item -ItemType Directory -Force $dir | Out-Null
Copy-Item "$env:JAVA_HOME\lib\security\cacerts" "$dir\cacerts"
$root = Get-ChildItem Cert:\LocalMachine\Root | Where-Object Subject -like 'CN=Norton Web/Mail Shield Root*' | Select-Object -First 1
Export-Certificate -Cert $root -FilePath "$dir\root.cer" | Out-Null
& "$env:JAVA_HOME\bin\keytool.exe" -importcert -noprompt -file "$dir\root.cer" -keystore "$dir\cacerts" -storepass changeit
$env:JAVA_TOOL_OPTIONS = "-Djavax.net.ssl.trustStore=$($dir -replace '\\','/')/cacerts"
```

## Using it

1. On first start allow access to photos and videos. With **limited** access only the items you pick
   are shown.
2. Join the same [Wi-Fi or hotspot](WIFI.md) as the PC. On the PC open **QR Code Pairing** and choose **Show pairing code**.
3. In the app open **My PC**, scan the code and approve on the PC if the numbers match.
4. On **Photos** tap single photos, or tick a day, a month or **Select all**.
5. Press **Send to PC** and keep the app open until it finishes.

Pairing is needed only once. The line at the top of the app shows **Connected to PC**, **Looking for your
PC** or **PC not found**; tap it to search again.

Files without a capture date (many downloads and chat images) are listed under their modification date.
