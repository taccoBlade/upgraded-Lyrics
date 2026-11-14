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

**GATEKEEP** is an experimental typography and kinetic motion engine designed for live music visualization. It connects directly with your active Spotify playback via client-side PKCE and renders synchronized lyrics line-by-line and word-by-word across a curated collection of aesthetic visualizer themes.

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

## 🔑 How to Connect Spotify (Step-by-Step Setup)

To use GATEKEEP with your live Spotify playback, you use your own Spotify Developer App (Client ID) using Spotify's secure client-side PKCE authorization.

### Step 1: Create a Spotify Developer App
1. Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and log in with your Spotify account.
2. Click **Create app** (top-right).
3. Fill in the details:
   - **App name**: `GATEKEEP` (or any name you like)
   - **App description**: `Synced lyrics visualizer`
   - **Redirect URIs**: Click **Add URI** and enter:
     - `https://gatekeep.saumya.space/callback`
     - *(Optional for local dev: `http://127.0.0.1:3000/callback`)*
   - **Which API/SDKs are you planning to use?**: Select **Web API**.
4. Check the terms checkbox and click **Save**.

![Spotify Developer Dashboard Settings](docs/images/spotify-app-settings.png)

### Step 2: Copy Your Client ID
1. On your app's dashboard, click **Settings** (top-right).
2. Copy the **Client ID** (a 32-character hex code, e.g., `d34e3ccc...`).

### Step 3: Connect in GATEKEEP
1. Open **[gatekeep.saumya.space](https://gatekeep.saumya.space)**.
2. Click the **Setup / Connect** button (or open the setup modal).
3. Paste your **Client ID** into the input field.
4. Click **Authorize with Spotify**.
5. Spotify will open the permission prompt — click **Agree**.
6. You will be redirected back to GATEKEEP — start playing music on your Spotify app (mobile, desktop, or web), and your lyrics will instantly sync!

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
