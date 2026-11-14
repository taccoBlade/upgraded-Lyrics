# VibeSync

VibeSync is a local-first Spotify companion for focused, synced lyric listening. It pairs live playback state with kinetic typography and a 12-theme visualizer; it does not sell features, export Spotify-derived artwork, or collect listening analytics.

## What it includes

- Spotify playback connection through NextAuth or client-side PKCE
- Local demo tracks and custom audio/LRC imports
- Synced lyrics with click-to-seek and manual timing adjustment
- A quiet, album-led listening canvas with 12 free visualizer themes
- A one-click Disconnect control that clears browser-held Spotify credentials

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Space | Play or pause |
| V | Cycle all 12 themes |
| Ctrl/Cmd + K | Open search and paste |
| [ / ] | Adjust lyric timing |
| Arrow keys | Seek or change volume |
| M | Toggle mute |
| ? | View shortcuts |

## Development

```bash
npm install
npm run dev
npm test
npm run build
```

Read the in-app [privacy notice](/privacy) for the local-storage and disconnect behavior.
