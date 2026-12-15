# Gatekeep for Android

Gatekeep opens https://gatekeep.saumya.space in Android System WebView. A fresh launch loads the latest production deployment. A GitHub commit only reaches the app after deployment succeeds. A running player stays on the loaded version until reloaded, so updates do not interrupt music.

The optional **Gatekeep for Android** download lives under **Profile → Support**. Android 8 or later and an up-to-date WebView are required. Google sign-in opens in the system browser and returns through **Return to Gatekeep**. The old debug preview used a different signing certificate. Sync or export local data before uninstalling that preview.

The scoped visibility adjustment for embedded YouTube playback is based on [Brave's Android playback patch](https://github.com/brave/brave-core/pull/33522/files). A foreground media service forwards Play, Pause, Previous and Next to the live player. Paused notifications expire after five minutes. Android power management and provider behavior can affect screen-off playback.

Installed clients check /api/app-version at launch, when returning to the foreground and every five minutes while visible. For web changes, Reload refreshes the page. For a newer Android build, Update opens the system installer after verifying the APK package, version and signing certificate. Android may require one-time permission to install from Gatekeep. The 0.2.0 build opens the signed APK in a browser for its first upgrade. An upgrade replaces the existing package and keeps local data.

## Native releases

Use JDK 17, Gradle 8.9 and Android SDK Platform 35 with ANDROID_HOME set. For development run `gradle :app:assembleDebug` from this directory. Use a separate test device for debug builds.

For native changes, increment versionCode and versionName in app/build.gradle, then run the following from this directory with Android build tools on PATH. Substitute the new version in both the filename and src/components/pwa/android-release.ts (including the integer code).

```sh
gradle :app:assembleRelease :app:lintRelease
apksigner sign --ks ~/.android/gatekeep-release.p12 --v4-signing-enabled false --out ../public/downloads/Gatekeep-0.3.4.apk app/build/outputs/apk/release/app-release-unsigned.apk
apksigner verify --verbose ../public/downloads/Gatekeep-0.3.4.apk
zipalign -c 4 ../public/downloads/Gatekeep-0.3.4.apk
```

Reuse the original release key for every upgrade. Its password is stored in a Windows DPAPI-protected sidecar (.p12.dpapi) for the Windows account that created the key. Back up the key and password securely outside Git. The sidecar alone cannot be restored on another computer.

### Automated CI releases

Pushing a version tag (`git tag v0.3.5 && git push origin v0.3.5`) or running the **Build and sign Android APK** GitHub Actions workflow builds, signs, verifies, commits `public/downloads/Gatekeep-<version>.apk` + `src/components/pwa/android-release.ts` to `main`, and creates a GitHub Release.

Required GitHub repository secrets (**Settings → Secrets and variables → Actions**):

- `ANDROID_KEYSTORE_BASE64`: Base64 contents of `~/.android/gatekeep-release.p12` (on PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\.android\gatekeep-release.p12")) | Set-Clipboard`).
- `ANDROID_KEYSTORE_PASS`: Keystore password.
- `ANDROID_KEY_ALIAS` *(optional)*: Key alias if the keystore contains multiple keys.
- `ANDROID_KEY_PASS` *(optional)*: Key password if different from the keystore password.
