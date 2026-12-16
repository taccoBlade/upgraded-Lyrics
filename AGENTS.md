# Gatekeep project rules

These rules apply only to this repository.

## Preserve playback on every change

The owner confirmed Android **0.3.8 (code 11)** on a phone. The stable reference is
`stable-0.3.8` at `472433530acb2269b734522d7e39c36c5cab1c27`.
Keep the tag fixed. A new version, deployment or successful build does not change
the baseline. Only the owner can designate a new stable baseline after phone testing.

Playback takes priority over new features. Keep unrelated UI, themes, timers,
device switching and account changes isolated from the active player. Avoid
changing audio routing, WebView lifecycle, queue handling, media commands or
the Android foreground service unless the task needs it.

- Screen lock, backgrounding and unlocking must preserve audible playback, the
  selected track and its position. Artwork or a playing flag alone is insufficient.
- Play must resume the actual player even if the store still says playing.
  Explicit pause and sleep expiry must stay paused.
- Preserve title, artist, cover, duration, advancing position, seek, pause, play,
  next and previous on the Android lock screen. No duplicate audio on unlock.
- Respect the selected queue and repeat mode. Never substitute a demo or stale
  track when a queue ends or a provider fails.

## Required verification

1. Before merging or shipping a feature, run `npm test` and `npm run test:playback`
   after `npm ci`. The playback test uses installed Google Chrome and local audio.
   For native changes also run `gradle :app:assembleRelease :app:lintRelease`
   from `android-gatekeep`.
2. A failed playback check blocks release. Compare with `stable-0.3.8`, isolate
   the regression and fix or roll back only the offending change. Never weaken
   checks to make them pass. Preserve unrelated work.
3. For playback-sensitive changes, verify the candidate on a physical Android
   phone before calling it stable. Play a two-song queue, lock for at least
   one minute, listen for uninterrupted audio and check the advancing timeline.
   Pause for ten seconds, resume, seek, skip both ways and let the queue end.
   Unlock and confirm the same track and position, correct artwork and one audio
   stream. Repeat with a new feature enabled and disabled when relevant.
4. Report which checks ran and what remains unverified. An automated browser
   simulation cannot certify Android power management. If no phone is available,
   label any requested test build as awaiting device verification.
