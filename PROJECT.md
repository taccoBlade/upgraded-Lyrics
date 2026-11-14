# VibeSync architecture

VibeSync is a Next.js 15 lyric visualizer built around four pieces:

- `src/stores/usePlayerStore.ts` owns playback, lyrics, timing, and the 12-theme registry order.
- `src/stores/useSpotifyStore.ts` owns local Spotify credentials, polling, playback commands, and credential cleanup on disconnect.
- `src/components/visualizer/` renders the kinetic lyric themes and ambient backdrop.
- `src/components/player/` provides the transport bar, command bar, Spotify setup, and local audio import.

The app intentionally has no Study HUD, Pomodoro timer, Picture-in-Picture interface, social image exporter, commerce flow, remote user database, or analytics integration.
