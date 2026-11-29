# Crossfade engine preview

In Sound Lab, open Playback and set Crossfade to 0–12 seconds. Account Settings also exposes the control. Zero is the default. Guest preferences persist in the browser library. Signed-in preferences use the account’s existing library snapshot. Apply the new preference migration to the preview database before testing cloud sync or rate-limited account notices.

## Implementation

| Files | Change |
| --- | --- |
| SoundCore.ts, AudioController.tsx, useQueueCrossfade.ts | The existing preload element and DSP playback element alternate roles. Each has its own gain upstream of the existing EQ, spectrum analyser and master volume. The native fallback stays available. |
| usePlayerStore.ts | Queue, track metadata, lyric owner and position change together near midpoint. The new position comes from the incoming media element. Completion retires the previous element without seeking the new one. |
| CrossfadeSetting.tsx, SoundLabDrawer.tsx, LoginGateModal.tsx, librarySync.ts, account/themes.ts | Integer seconds, owner-scoped persistence, snapshot sync and theme selection during handoff. |
| useCoverDissolve.tsx, ThemeTransitionOrchestrator.tsx, DockThumbnailCover.tsx, ThemeBackgroundCover.tsx, visualizer theme components, DynamicAlbumArtWatcher.tsx, globals.css | Two artwork layers follow the playback clock inside the existing renderer. Existing theme treatments, OLED styles and reduced-motion rules apply. Dynamic palette values interpolate on supported browsers. |
| middleware.ts, authOptions.ts, account/client.ts, account/database.types.ts, activity and lyrics routes, next.config.mjs | Bounded per-worker request limits, per-account notification throttling in PostgreSQL, bounded request bodies, fixed OAuth destinations, tighter CSP and server-side retention of the NextAuth refresh token. |
| Supabase migration and private-library.sql | Extend the owner-checked snapshot RPC with server validation. Validate two owners, anonymous access, numeric bounds and notification cooldowns. |
| Privacy page and tests/browser, tests/security, authentication tests | Document account retention and notifications. Exercise the browser engine and disposable account lifecycle. |

The mixer schedules cosine and sine envelopes on the AudioContext clock, with about 3 dB of overlap headroom and short entry/exit gain ramps. It uses the existing frame loop and media timeupdate events. Pause holds both decks, and resume schedules the remainder. Manual skips, seeks, queue edits and duration changes invalidate pending work. Short media clips cap overlap at half the shorter duration. Repeat-one follows the normal replay path. Unavailable or insufficiently buffered sources fall back to normal routing.

## Verification

- Production Next.js build and TypeScript passed. Lint completed with warnings. All 442 repository tests passed.
- Desktop Chromium ran 20 consecutive queue transitions exercising 0, 1, 3, 6, 9 and 12 seconds. Across 99 generated reference markers, median absolute line timing error was 37.7 ms and p95 was 92.0 ms.
- Against 20 stored lyric annotations from *Apatheia (3 AM Drift)* and *Honey on the Tape*, measured median absolute timing error was 57.4 ms and p95 was 95.7 ms. The measurement compares the active lyric line with the media clock. Acoustic output latency and the accuracy of the original transcriptions require separate measurements.
- Browser interaction checks covered overlapping pause/resume, seeking, rapid skips, preload failure, queue removal, shuffle, end of queue, volume and mute. Reproduce with Python Playwright, Chromium, npm dependencies and a disposable checkout using `python tests/browser/crossfade/verify.py`.
- PostgreSQL isolation checks passed for two identities and anonymous access. A separate disposable GoTrue and PostgreSQL run registered two users and exercised access-token expiry, refresh, global logout, refresh-token revocation, recovery, password change, deletion and restoration with deletion-ledger replay. Reproduce with Docker using `python tests/security/account_lifecycle.py`.
- Gitleaks scanned 207 historical commits before this branch commit. A separate signature scan examined 1,667 historical text blobs. Neither found an exposed service-role key or notification credential. npm audit reported zero known vulnerabilities in the lockfile.

## Preview and release limits

Spotify observer playback, non-CORS native playback, streams marked ineligible, and media lacking a usable running Web Audio graph use the ordinary transition. Browser autoplay policy still applies. Mobile viewport interaction was tested in Chromium. Physical iOS/Android lock-screen playback, Bluetooth latency, remote buffering under real cellular conditions and rendered appearance of every cinematic theme require device review.

No production account, hosting setting or database was changed for these checks. SQL migrations, SMTP delivery, real OAuth settings, hosted request limits and backup lifecycle settings need verification on the intended deployment. Worker-side request counters are per instance; notification cooldowns and library write limits are database-wide. The enforced CSP covers framing, base URLs, objects, inline event attributes and form actions. The broader script/resource policy is report-only. Review production violations before enforcing it.

Account data stays until explicit deletion. GATEKEEP has no inactivity-deletion job. The configured backup lifecycle targets daily, weekly and monthly expiration at 7, 28 and 93 days. Restore procedure, independent deletion ledger, exports, retention and access-token validity after logout are documented in [accounts and recovery](accounts-and-recovery.md). Supabase documents default indefinite sessions, configurable session limits and plan-dependent backup retention. [Session behavior](https://supabase.com/docs/guides/auth/sessions) · [Backup behavior](https://supabase.com/docs/guides/platform/backups)
