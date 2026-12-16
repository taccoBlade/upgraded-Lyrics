# Somera for Android Auto

Somera is an owner-paired test APK with its own package, media session, queue and library. The phone notebook has an illustrated landscape. Android Auto presents the library and transport controls through its media host.

## Pair and play

1. Install the Somera preview on the phone and open **Pair this phone**.
2. Compare the six characters with the pairing page in the phone browser. Sign in to Gatekeep as the verified primary owner and tap **Pair for four hours**, then **Open Somera**.
3. Tap **Add audio files** to import from the Android file picker or **Refresh Vault** to load up to 200 available recordings. Select a track on the phone, or browse Somera on the connected Android Auto host.
4. Use **Save moment** to bookmark a position. **Continue listening**, **Favorites**, **Recently played** and **Saved moments** are available on both screens. Android Auto can also request playback by title, artist or album using voice search.

Somera checks its owner grant online on cold start and periodically while in use. Pair again when it expires. **Unpair this phone** clears the saved grant, notebook and file permissions. Audio imports stay in their original locations.

## Prototype verification

Build from this directory using JDK 17, Android SDK 35 and Gradle 8.11.1. Run `gradle :app:assembleDebug :app:assembleRelease :app:lintRelease`. The installable preview is under `app/build/outputs/apk/debug/`.

Test with two distinguishable tracks. Lock the phone for a minute, listen through the transition, check the advancing timeline, pause, resume, seek, skip, and verify the queue ending. Test headphones disconnecting, the car reconnecting, and a saved moment after a cold start. The project's phone-confirmed Gatekeep baseline is Android 0.3.8. Physical phone and car tests are required for Somera.

For a development install, follow Google's [Android Auto testing guide](https://developer.android.com/training/cars/testing) for the desktop head unit and the real-car developer settings for sideloaded media apps.
