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
- **Comprehensive Verification**: 378 unit and boundary tests ensuring complete playback resilience.

---

## 🎨 Visualizer Themes

Switch themes on the fly by pressing `T` or clicking the theme button in the top control bar:

1. **Emotional Damage 2.0 (Psychological Memory Echo)**
   - Typographic fragmentation, residual afterimages, and controlled red/cyan chromatic aberration.
   - Three dynamic states: **Calm**, **Unstable**, and **Collapse** reacting to playback tension.

2. **Riot Zone (Sequential Word Combat)**
   - High-energy punk zine collage typography.
   - Words dynamically fly in and fight one-on-one for the spotlight with spring rotations and physical impacts.

3. **JS Terminal / v8-vocal-runtime**
   - Retro CRT developer terminal visualizer with real-time stdout streams.
   - Includes a responsive, square CRT spectrogram raster canvas and adaptive color-palette extraction from active album art.

4. **Void Theme**
   - Deep minimalist aesthetic featuring centered, faded monochrome album artwork.
   - Static, high-readability typography with a subtle 5% ambient micro-glow.

5. **Swiss Editorial**
   - High-end graphic design monograph layout with stark monochrome typography, strict grid alignment, and subtle metadata counters.

6. **Apple Spatial**
   - Fluid typography with frosted glass textures, spatial depth, and gentle ambient light reflections.

7. **Constellation**
   - Word-by-word kinetic star charting with celestial coordinate lines and luminous orbital trails.

8. **Thermal FLIR**
   - False-color thermal camera imagery with heatmap chromatic dispersion and HUD telemetry.

9. **Liquid Type**
   - Viscous, fluid displacement shaders distorting typographic contours with rhythmic wave physics.

10. **Xerox '89**
    - High-contrast photocopy art with halftone dots, mechanical paper degradation, and tape artifacts.

11. **Spotify 3D Card**
    - Tilt-reactive, depth-mapped 3D perspective album artwork card with ambient color-glow projection.

12. **Kinetic Puncher / Video Edit**
    - AMV / kinetic typography engine scoring syllables, punch words, and focal impact scales.

---

## 🔐 How to Login & Connect Spotify

### Option 1: Automatic OAuth Sign-In (Recommended)
1. Visit **[gatekeep.saumya.space](https://gatekeep.saumya.space)**.
2. Click **Connect Spotify** in the top navigation or dock.
3. You will be redirected to the secure Spotify authorization screen.
4. Click **Agree** to authorize live playback reading permissions (`user-read-playback-state`, `user-modify-playback-state`, `user-read-currently-playing`).
5. You'll be redirected back to GATEKEEP — start playback on any Spotify app (desktop, mobile, or web), and lyrics will immediately sync!

### Option 2: Custom Spotify Developer App (Self-Hosted / BYOK)
If you are hosting your own instance or want to use your personal Spotify Developer Client ID:
1. Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Create an App and copy your **Client ID**.
3. Under **Redirect URIs**, add:
   - For local development: `http://127.0.0.1:3000/callback` (or `http://localhost:3000/callback`)
   - For your production domain: `https://your-domain.com/callback` (e.g. `https://gatekeep.saumya.space/callback`)
4. In GATEKEEP, click the settings gear / setup modal and paste your custom Client ID.
5. Authorize using direct PKCE.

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

# Run comprehensive 4-tier test suite (378 tests)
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
