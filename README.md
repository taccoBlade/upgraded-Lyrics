<p align="center">
  <img src="public/gatekeep-logo.jpg" alt="GATEKEEP" width="160" height="160" style="border-radius: 50%;" />
</p>

<h1 align="center">GATEKEEP. — Synced Lyrics & Kinetic Visualizer</h1>

<p align="center">
  <strong>A local-first, privacy-respecting synchronized lyrics visualizer and audio companion for your Spotify playback.</strong>
</p>

<p align="center">
  <a href="https://gatekeep.saumya.space"><strong>Live App: gatekeep.saumya.space</strong></a> &bull;
  <a href="https://topmate.io/saumya_parekh/2408148">Support on Topmate</a>
</p>

---

## ⚡ Overview

**GATEKEEP** is an experimental typography and kinetic motion engine designed for live music visualization. It connects directly with your active Spotify playback (via NextAuth or standard PKCE) and renders synchronized lyrics line-by-line and word-by-word across a curated collection of aesthetic visualizer themes.

- **Local-First & Privacy Conscious**: No backend tracking, no analytics, no external databases. All credentials remain in your local browser session.
- **Dynamic Timing & Offset**: Fine-tune timestamp drift on the fly with keyboard nudging (`[` / `]`).
- **Comprehensive Verification**: 373 unit and boundary tests ensuring complete playback resilience.

---

## 🎨 Visualizer Themes

Switch themes on the fly by pressing `T` or clicking the theme selector in the top bar:

1. **Riot Zone (Punk Anarchy & Word Combat)**
   - High-voltage punk zine typography with burnt edges, warm embers, and floating fire cinders.
   - Incoming words violently tackle and knock previous words aside in aggressive 1-on-1 combat.

2. **JS Terminal / v8-vocal-runtime**
   - Retro CRT developer terminal with live AST token execution and real-time stdout streams.
   - Square CRT spectrogram raster canvas with dynamic color-palette syncing from active album art.

3. **Void Theme (Minimal Celestial Planetary)**
   - Deep minimalist aesthetic featuring a centered, gently blurred monochrome album artwork planetoid.
   - Weightless starlight points and static, crisp typography with a subtle 5% micro-glow.

4. **Liquid Type (Viscous Fluid Simulation)**
   - Viscous SVG displacement shader distorting typographic contours with rhythmic wave physics.
   - Features a submerged, rotating album cover distorted through real-time caustic water ripples.

5. **Swiss Editorial**
   - High-end graphic design monograph layout with stark monochrome typography, strict grid alignment, and subtle metadata counters.

6. **Constellation**
   - Word-by-word kinetic star charting with celestial coordinate lines and luminous orbital trails.

7. **Thermal FLIR**
   - False-color thermal camera imagery with heatmap chromatic dispersion and HUD telemetry.

8. **Xerox '89**
   - High-contrast photocopy art with halftone dots, mechanical paper degradation, and tape artifacts.

9. **Spotify 3D Card**
   - Tilt-reactive, depth-mapped 3D perspective album artwork card with ambient color-glow projection.

---

## 🔐 How to Login & Connect Spotify

### Option 1: One-Click OAuth Sign-In (For You & Visitors)
1. Open **[gatekeep.saumya.space](https://gatekeep.saumya.space)**.
2. Click **Connect Spotify** in the top navigation or dock.
3. Spotify will present their official authorization consent prompt:

```
┌─────────────────────────────────────────────────────────────┐
│                       Spotify                               │
│                                                             │
│   GATEKEEP wants access to your Spotify account:            │
│                                                             │
│   • View your currently playing track                       │
│   • View playback state and devices                         │
│   • Control playback on your devices (seek & sync)          │
│                                                             │
│             [ AGREE ]          [ Cancel ]                   │
└─────────────────────────────────────────────────────────────┘
```

4. Click **Agree** — you'll be redirected back to GATEKEEP and lyrics will immediately sync with your music!

---

### Option 2: Custom Spotify Developer App (Self-Hosted / BYOK)
If you run your own instance or want to use your own Spotify Developer Client ID:

![Spotify Developer Dashboard Settings](docs/images/spotify-app-settings.png)

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and create an app.
2. Go to **Settings** and copy your **Client ID**.
3. Under **Redirect URIs**, add:
   - For local development: `http://127.0.0.1:3000/callback`
   - For production: `https://gatekeep.saumya.space/callback`
4. Click **Save**.
5. In GATEKEEP, click the settings modal, paste your Client ID, and authorize.

---

### 🔄 Authorization Architecture

![Spotify Authorization Flow](docs/images/spotify-oauth-flow.png)

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| <kbd>Space</kbd> | Play / Pause playback |
| <kbd>T</kbd> | Cycle next visualizer theme |
| <kbd>H</kbd> | Toggle HUD / UI visibility (Zen mode) |
| <kbd>[</kbd> / <kbd>]</kbd> | Nudge lyric timing (-200ms / +200ms) |
| <kbd>Esc</kbd> | Close active modals & menus |

---

## 🛠️ Local Development & Setup

### Prerequisites
- Node.js 18+ (tested up to Node 26)
- npm or pnpm

### Installation
```bash
# Clone the repository
git clone https://github.com/taccoBlade/upgraded-Lyrics.git
cd upgraded-Lyrics

# Install dependencies
npm install

# Setup environment variables
cp .env.example .env.local
```

### Environment Variables
Configure your `.env.local`:
```env
NEXT_PUBLIC_SPOTIFY_CLIENT_ID=your_spotify_client_id_here
SPOTIFY_CLIENT_ID=your_spotify_client_id_here
SPOTIFY_CLIENT_SECRET=your_spotify_client_secret_optional
NEXT_PUBLIC_REDIRECT_URI=http://127.0.0.1:3000/callback
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=your_nextauth_secret_hash
```

### Run Dev Server & Tests
```bash
# Start Next.js development server
npm run dev

# Run comprehensive test suite (373 tests)
npm test

# Build for production
npm run build
```

---

## 🛡️ Security & Privacy Architecture

- **No Remote Credential Storage**: Spotify access tokens are stored only in your browser's `localStorage` / session storage.
- **One-Click Disconnect**: The disconnect button wipes all stored tokens, PKCE verifiers, and session state instantly.
- **Environment Isolation**: `.env.local` is strictly excluded from version control via `.gitignore`.
- **Zero Third-Party Trackers**: No advertising trackers or telemetries are bundled into the application.

---

## 📄 License

MIT License. Designed & Developed by **Saumya Parekh**.
Support the creator: [Topmate](https://topmate.io/saumya_parekh/2408148).
