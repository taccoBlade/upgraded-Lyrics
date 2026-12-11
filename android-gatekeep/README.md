# Gatekeep for Android

This Android preview opens the production Gatekeep site inside its own WebView. Google sign-in opens in the device browser and returns to the app through the **Return to Gatekeep** button. The app uses the package name `space.saumya.gatekeep`.

The WebView applies the same visibility idea as [Brave's Android playback patch](https://github.com/brave/brave-core/pull/33522/files), scoped to the embedded YouTube player. A foreground media service displays the current track and a Pause action while Gatekeep plays. Screen-off playback needs testing on a physical phone.

## Build

Use JDK 17, Gradle 8.9 and Android SDK Platform 35. Set `ANDROID_HOME` to the SDK directory, then run this command from `android-gatekeep`.

```sh
gradle :app:assembleDebug
```

The preview APK is at `app/build/outputs/apk/debug/app-debug.apk`. The live site must include the Android sign-in route and callback before sign-in works in the app.
