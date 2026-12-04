# PROJECT VAULT — Performance & Measurement Plan

## 1. Streaming & Seeking Targets

- **Zero Full-File Buffering:** `/api/vault/stream/[trackId]` must pipe `ReadableStream` directly from Google Drive `alt=media` to the HTTP response.
- **HTTP Range Support:** Forward client `Range: bytes=start-end` to Google Drive and return `206 Partial Content` with `Content-Range`, `Content-Length`, `Accept-Ranges: bytes`, and accurate audio `Content-Type` (`audio/mpeg`, `audio/mp4`, `audio/flac`, `audio/ogg`, `audio/wav`).
- **Cancellation:** Propagate `request.signal` (`AbortSignal`) to upstream Drive `fetch` so seeking or skipping immediately aborts abandoned streams.
- **Precise Seeking:** `AudioController.tsx` uses verified `audio.currentTime` as the authoritative playback clock; buffering stalls must not advance lyric or visualizer timestamps.

## 2. Sequential FLOW Analysis

- Upcoming queue tracks are analyzed **one at a time** in order: Track 02 completes before Track 03 begins, then Track 04.
- Compact analysis results (BPM, key, energy, loudness, sections, mood/language tags) are persisted in Supabase `vault_audio_analysis` so tracks are analyzed once.

## 3. Metrics to Measure (Phase 10)

All metrics below will be measured directly against the running app and recorded here (never estimated):
- Playback startup latency (TTFB and `canplay` ms)
- Seek accuracy delta (requested time vs `audio.currentTime` after `seeked`)
- Supabase database storage & egress (MB)
- Google Drive API calls per session / per day
- Serverless function memory footprint during streaming
