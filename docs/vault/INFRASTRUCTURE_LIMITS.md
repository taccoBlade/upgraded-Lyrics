# PROJECT VAULT — Infrastructure Limits & Free-Tier Budgets

## 1. Cost Constraint
**Target: $0.00 additional infrastructure expenditure.** No paid Google Cloud billing, no paid Drive tiers, no extra paid storage or third-party APIs.

## 2. Free-Tier Guardrails

| Resource | Free-Tier Ceiling | VAULT Budget & Circuit Breaker |
|---|---|---|
| **Google Drive API v3** | Standard Free Tier (12,000 queries / 60s project; 1,200 / 60s user) | Track API calls in memory/DB. Soft cap optional background tasks (artwork/metadata enrichment/sync) at configured daily budget; reserve quota for active user playback. |
| **Google Drive Storage** | ~4 TB personal Drive | ~2,500 tracks × 5–6 MB ≈ 12.5–15 GB (<0.5% of capacity). |
| **Vercel Serverless** | Hobby/Pro execution & bandwidth limits | Stream responses without buffering full 6 MB+ files in RAM; keep `Range` chunks bounded; avoid redundant preloads (1 next track only). |
| **Supabase Free Tier** | 500 MB database, 5 GB egress/month | Store metadata + compact FLOW JSON only (~2–5 MB total for 2,500 tracks). Never store audio binaries in Supabase. Store album art as small compressed thumbnails or on-demand Drive-backed endpoints with cache headers. |

## 3. Bandwidth & API Conservation Rules
- Search queries hit **Supabase only** — never Google Drive.
- Incremental sync uses **Google Drive Changes API** (`changes.list` with saved `pageToken`) instead of full recursive folder scans.
- `AudioController` preloads **at most 1 upcoming track** and cancels obsolete fetches on queue changes.
