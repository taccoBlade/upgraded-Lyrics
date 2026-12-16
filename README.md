<p align="center">
  <img src="public/gatekeep-logo.jpg" alt="GATEKEEP" width="160" height="160" style="border-radius: 50%;" />
</p>

<h1 align="center">GATEKEEP. — Synced Lyrics &amp; Kinetic Visualizer</h1>

<p align="center">
  <strong>A kinetic typography and synchronized lyrics visualizer with discovery, playlist migration, and private cloud libraries.</strong>
</p>

<p align="center">
  <a href="https://gatekeep.saumya.space"><strong>Live App: gatekeep.saumya.space</strong></a>
</p>

---

## Android updates and stable playback

Gatekeep 0.3.8 (code 11) is the phone-tested playback baseline. The fixed Git tag is `stable-0.3.8`. Future changes must pass the playback checks in [the project rules](AGENTS.md).

When the installed Android app detects a newer published APK, it requires the update before you can continue using the player interface. Tap **Download update**, open the downloaded APK, complete the Google Play Protect scan if prompted, and confirm **Update** in Android. Reopen Gatekeep after installation.

The verified primary owner can select two additional lyric treatments from the theme gallery. The selection is saved on that device. Themes use their original visual settings. See the [Somera prototype guide](android-somera/README.md) for the separate Android Auto test app.

## Overview

**GATEKEEP.** renders word- and line-synchronized lyrics at 60 FPS across ten bespoke visual themes, paired with:

- **Frequencies**: Music discovery (`Trending Global`, `Trending India`, `Heavy Rotation`, `The Essentials`, `Desi Frequencies`, `Urban Desi`, `After Dark`), catalog search, queue management, and **Spotify playlist migration** (via Spotify link, Spotify Account Data JSON, Exportify CSV, or plain tracklists).
- **Unreleased Vault**: Dedicated archival explorer for unreleased artist trackers and recordings.
- **Spotify Live Sync**: Client-side PKCE authorization for live playback tracking and Web Playback SDK support.
- **Private Cloud Library**: Optional Google and email/password accounts backed by Supabase with owner-scoped RLS, local IndexedDB caching, guest-library merge, and JSON export/restore.
- **Cover-Derived Audio Underglow**: Sound-reactive sideways-gliding ambient light beneath the playback dock and catalog dialogs, derived from the active track's artwork.

---

## Visualizer Themes (1–10)

Switch themes with `T` or the top-center theme capsule:

1. **ASTRAEUS** (`constellation`) — Celestial star charting with orbital trails and needle scrubber.
2. **DAEMON** (`js-terminal`) — Retro CRT developer terminal with live token execution and rasterized cover art.
3. **PYRAXIS** (`thermal-flir`) — False-color infrared FLIR camera telemetry and heat-bloom transitions.
4. **AXIOMA** (`swiss-editorial`) — 12-column Swiss modernist editorial grid and stark typography.
5. **EREBOS** (`void`) — Minimalist planetary void with monochrome ambient artwork.
6. **ERIS** (`riot-zone`) — Punk zine typography with embers and distressed poster layers.
7. **EUPHONIA** (`spotify-card-3d`) — Depth-mapped 3D album card with turntable stylus scrubber.
8. **MNEMOSYNE** (`xerox-89`) — High-contrast photocopy zine aesthetic with halftone grain.
9. **ONEIRIS** (`overworld`) — Retro pixel-art horizon with snowfall and gold pixel star scrubber.
10. **THALASSION** (`abyssal-trench`) — Deep pelagic oceanic bioluminescence with swimming dolphin scrubber.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| <kbd>Space</kbd> | Play / Pause playback |
| <kbd>T</kbd> | Cycle next visualizer theme |
| <kbd>H</kbd> | Toggle minimal HUD (keeps `GATEKEEP.`, theme selector, and clock) |
| <kbd>/</kbd> | Open Frequencies (discovery, search, migrate, library) |
| <kbd>[</kbd> / <kbd>]</kbd> | Nudge lyric timing (`-50ms` / `+50ms`, <kbd>\\</kbd> to reset) |
| <kbd>F</kbd> | Toggle fullscreen |
| <kbd>?</kbd> | Show keyboard shortcuts |
| <kbd>Esc</kbd> | Close active modals &amp; menus |

---

## Local Development

### Prerequisites
- Node.js 22+
- npm

### Setup
```bash
git clone https://github.com/taccoBlade/upgraded-Lyrics.git
cd upgraded-Lyrics
npm install
cp .env.example .env.local
npm run dev
```

Open `http://127.0.0.1:3000` (when `NEXT_PUBLIC_ACCOUNTS_ENABLED=false`, GATEKEEP runs in guest mode with local library + Spotify Connect; see [`docs/accounts-and-recovery.md`](docs/accounts-and-recovery.md) for Supabase account &amp; backup setup).

### Verification
```bash
npm run lint
npx tsc --noEmit
npm test
npm run build
```
