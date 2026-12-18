# iOS

The app in `mobile/` is written for iOS 16.4 or newer as well as Android, but **it has not been built
or run on iOS**: that needs a Mac with Xcode.

On a Mac, with an iPhone connected:

```sh
cd mobile
npm install
npx expo run:ios --device
```

Signing needs an Apple ID, set in Xcode under Signing & Capabilities.

Pairing, date selection and backup work as described in [ANDROID.md](ANDROID.md#using-it).

## Build without a Mac (GitHub Actions)

`.github/workflows/ios.yml`, at the top of the repository, builds the app on a GitHub macOS runner. Push the repository to GitHub, open
**Actions > iOS build > Run workflow**, then download the `PhotoSync-unsigned-ipa` artifact.

The `.ipa` is **unsigned**, so it will not install as it is. Sign and install it from Windows with
[Sideloadly](https://sideloadly.io) or AltStore, using your Apple ID. A free Apple ID works, but the app
expires after 7 days and must be installed again; a paid Apple Developer account lasts a year.
