# Building the MyClass Android APK

The app is a Vite + React SPA wrapped with **Capacitor**. The web build is copied into the native
`android/` Gradle project; you build the APK with Android Studio / Gradle.

## One-time prerequisites
- **Android Studio** (latest) with the Android SDK + an emulator or a device.
- **JDK 17** (bundled with recent Android Studio).
- Accept SDK licenses (`sdkmanager --licenses`) the first time.

## Build + run flow
From `mobile/`:

```bash
# 1. Build the web app and copy it + plugins into the android project
npm run sync:android        # = npm run build && cap sync android

# 2. Open the native project in Android Studio
npm run open:android        # = cap open android
```

Then in Android Studio: **Run ▶** on a device/emulator, or **Build → Build Bundle(s)/APK(s) → Build APK(s)**.

### Or from the command line (SDK installed, `ANDROID_HOME` set)
```bash
npm run sync:android
cd android
./gradlew assembleDebug      # Windows: gradlew.bat assembleDebug
# APK → android/app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

## Notes
- **Re-sync after any web change:** `npm run sync:android` (rebuilds `dist/` and copies it in).
- **Data is on-device:** SQLite via `@capacitor-community/sqlite` (a real DB file on Android),
  photos via `@capacitor/filesystem` (app data dir). No network, no server.
- **App id / name:** set in `capacitor.config.ts` (`com.myclass.offline` / "MyClass").
- **Release build:** `./gradlew assembleRelease` + signing config (set up a keystore in
  `android/app/build.gradle`) — see Capacitor's Android deployment docs.
- The web `jeep-sqlite` element + `public/assets/sql-wasm.wasm` are only used for browser dev
  (`npm run dev`); on the device the native SQLite plugin is used directly.
