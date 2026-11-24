# GATEKEEPENGINE V2: Spotify Import Strategy & Catalog Resolution Bridge

**Document ID**: `docs/research/SPOTIFY_IMPORT_STRATEGY.md`  
**Milestone**: Milestone 3 (Phase 0: Music Player & Provider Research Suite)  
**Target Repository**: `c:\Users\saumy\Downloads\gatekeep-engine-v2`  
**Feature Branch**: `feature/gatekeep-engine-v2`  
**Author**: GATEKEEP Research Suite Author  
**Date**: 2026-11-24  
**Status**: APPROVED / NORMATIVE  

---

## 1. Executive Summary

Spotify is the dominant global streaming ecosystem, holding billions of user playlists and rich musical metadata. However, strict technical and legal constraints imposed by Spotify—namely the **permanent deprecation of 30-second `preview_url`s in late 2024** and the **DRM/Encrypted Media Extensions (EME) boundaries of the Spotify Web Playback SDK**—prevent web audio applications from directly analyzing Spotify audio in real time via the Web Audio API.

To deliver full-fidelity 60 FPS audio-reactive visualizers, 10-band equalization, and continuous playback without violating Spotify Terms of Service or compromising browser security, GATEKEEPENGINE V2 establishes the **"Decoupled Metadata & Audio Source" Pattern** (the architectural model validated by Spotube and Feishin):
1. **Metadata Ingestion**: Spotify is treated strictly as a **Playlist & Metadata Import Source** (via OAuth 2.0 PKCE or static Exportify CSV/JSON files) and as an **External Playback Observer** (`/v1/me/player`).
2. **Catalog Resolution Bridge**: Imported tracks are dynamically resolved against permitted, full-track streaming catalogs (Audius, Jamendo, and local demo libraries) using fuzzy string similarity algorithms (Levenshtein distance, token normalization, and duration tolerance clamping).

---

## 2. Spotify OAuth 2.0 PKCE Flow Architecture

Because GATEKEEP is hosted on serverless/static platforms without a persistent backend server, authenticating with Spotify must strictly adhere to the **OAuth 2.0 Authorization Code Flow with Proof Key for Code Exchange (PKCE)** (RFC 7636). This flow eliminates the need to expose a `client_secret` in client-side code.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       SPOTIFY OAUTH 2.0 PKCE FLOW                           │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  [User Browser]                                           [Spotify Accounts]│
│         │                                                          │        │
│  1. Generate code_verifier (43-128 random chars)                   │        │
│  2. Compute code_challenge = SHA256(code_verifier) | Base64URL     │        │
│  3. Store code_verifier in sessionStorage                          │        │
│         │                                                          │        │
│  4. Redirect: /authorize?client_id=...&response_type=code          │        │
│         &code_challenge_method=S256&code_challenge=...             │        │
│         ──────────────────────────────────────────────────────────▶│        │
│                                                                    │        │
│  5. User logs in & grants scopes (playlist-read-private, etc.)     │        │
│  6. Redirect back to callback URL with auth code                   │        │
│         ◀──────────────────────────────────────────────────────────│        │
│         │                                                          │        │
│  7. POST https://accounts.spotify.com/api/token                    │        │
│     Body: grant_type=authorization_code                            │        │
│           &client_id=...&code=...&redirect_uri=...                 │        │
│           &code_verifier=... (retrieved from sessionStorage)       │        │
│         ──────────────────────────────────────────────────────────▶│        │
│                                                                    │        │
│  8. Response: { access_token, refresh_token, expires_in }          │        │
│         ◀──────────────────────────────────────────────────────────│        │
│         │                                                          │        │
│  9. Store access_token in memory / encrypted cookie                │        │
│     Fetch user playlists: GET https://api.spotify.com/v1/me/playlists       │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 2.1 PKCE Implementation Implementation Contract
```typescript
// Client-Side PKCE Cryptographic Helpers
export async function generateCodeVerifier(): Promise<string> {
  const array = new Uint8Array(64);
  window.crypto.getRandomValues(array);
  return base64UrlEncode(array);
}

export async function generateCodeChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const digest = await window.crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

function base64UrlEncode(buffer: Uint8Array): string {
  let str = '';
  for (let i = 0; i < buffer.byteLength; i++) {
    str += String.fromCharCode(buffer[i]);
  }
  return btoa(str)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}
```

---

## 3. Playlist Import Format Analysis

GATEKEEPENGINE V2 supports two primary file-based playlist import formats in addition to direct OAuth synchronization:

### 3.1 Exportify CSV Schema
Exportify (`exportify.net`) is the de-facto standard open-source utility for backing up Spotify playlists. The generated CSV conforms to the following strict header specification:

```csv
Track URI,Track Name,Artist URI(s),Artist Name(s),Album URI,Album Name,Album Release Date,Album Image URL,Disc Number,Track Number,Track Duration (ms)
spotify:track:6rqhFgbbKwnb9MLmUQDhG6,Speak to Me,spotify:artist:0k17h0D3J5VfsdmQ1iZtE9,Pink Floyd,spotify:album:4LH4d3cOWNNXdsqFd4GS1t,The Dark Side of the Moon,1973-03-01,https://i.scdn.co/image/ab67616d0000b273ea7caaff71dea1051d49b2fe,1,1,67360
spotify:track:2ctvdKmETyOzPb2GiJJT53,Breathe (In the Air),spotify:artist:0k17h0D3J5VfsdmQ1iZtE9,Pink Floyd,spotify:album:4LH4d3cOWNNXdsqFd4GS1t,The Dark Side of the Moon,1973-03-01,https://i.scdn.co/image/ab67616d0000b273ea7caaff71dea1051d49b2fe,1,2,169400
```

- **Parsing Pipeline**:
  1. The client parses the CSV using RFC 4180-compliant comma-splitting with quote handling.
  2. Extracts `Track Name`, `Artist Name(s)` (taking the primary artist before any comma), `Album Name`, `Track Duration (ms)`, and `Album Image URL`.
  3. Maps to the unified `GatekeepTrack` entity.

### 3.2 Spotify Web API JSON Schema
When syncing playlists via OAuth, the API returns objects structured according to the official Spotify Web API schema:

```json
{
  "id": "37i9dQZF1DXcBWIGoYBM5M",
  "name": "Today's Top Hits",
  "description": "The hottest tracks right now.",
  "images": [{ "url": "https://i.scdn.co/image/ab67706f00000002..." }],
  "tracks": {
    "total": 50,
    "items": [
      {
        "track": {
          "id": "1BxfuPKGuaTgP7aM0XbdYZ",
          "name": "Cruel Summer",
          "artists": [{ "id": "06HL4z0CvFAxyc27GXpf02", "name": "Taylor Swift" }],
          "album": {
            "name": "Lover",
            "images": [{ "url": "https://i.scdn.co/image/ab67616d0000b273..." }]
          },
          "duration_ms": 178426,
          "external_ids": { "isrc": "USUG11901408" },
          "preview_url": null
        }
      }
    ]
  }
}
```

---

## 4. The Critical `preview_url` Deprecation (Late 2024)

Prior to November 2024, many third-party music apps relied on Spotify's `preview_url` field, which provided an unauthenticated 30-second MP3 snippet hosted on `p.scdn.co`.

- **Deprecation Event**: On **November 27, 2024**, Spotify rolled out a major breaking change across the Spotify Web API. Newly created developer apps and refreshed tokens returned `preview_url: null` across all tracks.
- **Root Cause**: Spotify terminated agreements allowing unauthenticated distribution of music snippets to third-party developers, forcing apps to transition either to the DRM-protected Web Playback SDK or to external playback handoffs.
- **Architectural Directive for GATEKEEP**: **Any expectation of using Spotify's `preview_url` for audio playback or visualizer analysis must be permanently discarded.** The player must never depend on `preview_url`.

---

## 5. Spotify Web Playback SDK & DRM (EME) Boundaries

A common misconception is that the **Spotify Web Playback SDK** (`sdk.scdn.co/spotify-player.js`) can be used to stream audio into Web Audio visualizers:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                 SPOTIFY WEB PLAYBACK SDK: DRM / EME BARRIER                 │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  [Spotify Web Playback SDK]                                                 │
│         │                                                                   │
│         ▼                                                                   │
│  [Encrypted Media Extensions (EME)] (Widevine / FairPlay DRM)               │
│         │                                                                   │
│         ▼                                                                   │
│  [Protected Browser Audio Output Device] ────▶ [Hardware Speakers]          │
│                                                                             │
│  CRITICAL SECURITY RESTRICTION:                                             │
│  - EME audio streams are isolated by browser hardware security.             │
│  - AudioContext.createMediaElementSource(emeAudio) THROWS a SecurityError   │
│    or outputs PURE SILENCE to prevent unauthorized audio ripping.           │
│  - Consequently, Web Audio AnalyserNodes CANNOT extract frequency data,    │
│    and BiquadFilterNodes CANNOT equalize DRM-protected playback.            │
└─────────────────────────────────────────────────────────────────────────────┘
```

Furthermore, the Web Playback SDK enforces two major operational constraints:
1. **Premium Requirement**: Only users with an active Spotify Premium subscription can instantiate the SDK. Free users are blocked.
2. **Desktop Browser Restriction**: The Web Playback SDK is officially unsupported on mobile browsers (iOS Safari, Android Chrome).

### 5.1 The Spotify "Observer Mode"
While the Web Playback SDK cannot be tapped for Web Audio DSP, the Spotify Connect API (`/v1/me/player`) allows GATEKEEP to operate as a **Passive Visualizer Display**:
- The user plays music on their native Spotify app (mobile, desktop, Sonos).
- GATEKEEP polls `/v1/me/player` every 1.5 seconds to track playback progress, song title, and artist.
- A local high-resolution clock (`performance.now()`) interpolates progress smoothly at 60 FPS between API polls.
- Visualizers operate in **Procedural Harmonic Pulse Mode** using the track's tempo (BPM) and valence obtained from the Spotify Audio Features API (`/v1/audio-features/{id}`).

---

## 6. Catalog Resolution Bridge: Fuzzy Matching Pipeline

When a user imports a Spotify playlist, the tracks must be mapped to playable full audio streams from our permitted open providers (**Audius**, **Jamendo**, or **Local Demo**).

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       CATALOG RESOLUTION BRIDGE PIPELINE                    │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  [Imported Spotify Track]                                                   │
│  Title: "Midnight City (Radio Edit) [2011]"                                 │
│  Artist: "M83, Anthony Gonzalez"                                            │
│  Duration: 243,000 ms                                                       │
│  ISRC: "FR01T1100340"                                                       │
│         │                                                                   │
│         ▼                                                                   │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ Phase 1: String Normalization                                         │  │
│  │ - Normalized Title: "midnight city" (bracketed noise stripped)        │  │
│  │ - Primary Artist: "m83" (split on comma/ampersand)                    │  │
│  └──────────────────────────────────┬────────────────────────────────────┘  │
│                                     │                                       │
│                                     ▼                                       │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ Phase 2: Candidate Retrieval                                          │  │
│  │ Query Audius / Jamendo APIs with query: "midnight city m83"           │  │
│  │ Returns: List of candidate tracks                                     │  │
│  └──────────────────────────────────┬────────────────────────────────────┘  │
│                                     │                                       │
│                                     ▼                                       │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ Phase 3: Multi-Parameter Scoring & Clamping                           │  │
│  │ 1. Title Similarity: LevenshteinDistance(Target, Candidate) >= 0.85   │  │
│  │ 2. Artist Similarity: LevenshteinDistance(Target, Candidate) >= 0.80  │  │
│  │ 3. Duration Clamping: |T_target - T_candidate| <= max(12s, T * 0.08)  │  │
│  └──────────────────────────────────┬────────────────────────────────────┘  │
│                                     │                                       │
│                ┌────────────────────┴────────────────────┐                  │
│                │                                         │                  │
│      [Score >= 0.82 & Valid Delta]             [Score < 0.82 or Mismatch]   │
│                │                                         │                  │
│                ▼                                         ▼                  │
│  ┌───────────────────────────┐             ┌─────────────────────────────┐  │
│  │ Match Accepted            │             │ Candidate Rejected          │  │
│  │ Bind direct stream URL    │             │ Fallback to Demo Catalog or │  │
│  │ Direct-to-client playback │             │ mark track unresolvable     │  │
│  └───────────────────────────┘             └─────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 6.1 Normalization Algorithm
```typescript
export function normalizeTrackTitle(title: string): string {
  return title
    .toLowerCase()
    // Remove content within parentheses or brackets (feat, remastered, edit, live)
    .replace(/\(.*?\)|\[.*?\]/g, '')
    // Remove common clutter tokens
    .replace(/\b(feat|ft|remastered|deluxe|version|radio edit|original mix)\b/gi, '')
    // Remove non-alphanumeric punctuation
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function extractPrimaryArtist(artistStr: string): string {
  // Extract first artist before separators
  const primary = artistStr.split(/[,/&]/)[0];
  return primary
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .trim();
}
```

### 6.2 Levenshtein Distance & Token Similarity
```typescript
export function computeStringSimilarity(a: string, b: string): number {
  if (a === b) return 1.0;
  if (a.length === 0 || b.length === 0) return 0.0;

  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }

  const distance = matrix[b.length][a.length];
  const maxLen = Math.max(a.length, b.length);
  return 1.0 - distance / maxLen;
}
```

### 6.3 Duration Tolerance Clamping
Duration clamping prevents the resolution bridge from mapping an original studio track to a 10-minute live concert bootleg or a 30-second ringtone:
$$\Delta T_{\text{max}} = \max\left(12000 \text{ ms}, T_{\text{target}} \times 0.08\right)$$
$$\text{isValidDuration} = \left| T_{\text{target}} - T_{\text{candidate}} \right| \le \Delta T_{\text{max}}$$

---

## 7. Architectural Decisions for Engine V2

1. **OAuth PKCE Integration**: GATEKEEPENGINE V2 supports direct client-side Spotify OAuth with PKCE for read-only library importing (`user-library-read`, `playlist-read-private`).
2. **Exportify CSV & JSON Import**: The UI provides a drag-and-drop file import zone that immediately parses Exportify CSV and JSON backups without requiring any login.
3. **Automated Catalog Matching**: Imported Spotify tracks are matched against Audius and Jamendo using the 3-phase fuzzy resolution bridge.
4. **Observer Mode Support**: When playing Spotify natively via Spotify Connect, the engine operates in Observer Mode with procedural harmonic pulses synchronized to track tempo.
