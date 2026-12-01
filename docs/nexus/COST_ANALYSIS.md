# NEXUS — \$0 Infrastructure Cost & Quota Arithmetic

**Status**: `Verified`

---

## 1. Platform Free-Tier Envelope (Zero Monthly Spend)

| Platform / Layer | Free Allowance | NEXUS Usage Pattern | Exhaustion Margin |
|---|---|---|---|
| **Vercel Hobby Hosting** | 100 GB bandwidth/mo; 10s serverless timeout; client audio offload | Zero audio proxying (`0 B` media egress); `/api/nexus/diagnostics` < 2 KB JSON for owner only; `/api/lyrics` small cached LRC payloads | High headroom (`> 98%` static/API safe) |
| **Supabase Free Tier** | Auth + 500 MB PostgreSQL + 5 GB egress | Existing opt-in library/playlist sync (`librarySync.ts`) using normalized JSON payloads | Safe at hobby/early scale |
| **Client IndexedDB (`Dexie`) + LRU Cache** | Local browser storage (~quota-managed per origin) | Offline-first library storage, bounded metadata/match LRU caches (`<= 500` items metadata, zero permanent stream URL storage) | \$0 |
| **Audius Public REST** | 500,000 req/mo per IP; 10 req/s | Client-side debounced search (`180-250ms`) + request coalescing + 5m cache | \$0 |
| **Future Jamendo (If Authorized)** | 35,000 req/mo non-commercial | Bounded metadata cache avoids repeated artist/track lookups | \$0 |
| **Future MusicBrainz (If Authorized)** | Free CC0 data (`<= 1 req/s` strictly enforced) | Token-bucket throttler + long recording/ISRC cache | \$0 |
| **Future YouTube Data API v3 (If Authorized)** | **10,000 units/day** (`search.list` = **100 units**, i.e., **100 uncached searches/day** across global API key!) | **Bottleneck alert**: Shared global key CANNOT handle public uncached typing search without aggressive query caching, user-initiated Enter search, or quota increase approval | \$0 (strict quota cap) |

---

## 2. Why Zero-Proxy Audio Is Economically Mandatory

At **320 kbps MP3** (`40 KB/s`), one 4-minute song transfers **9.6 MB**. Just **10,417** proxied track plays would consume **100 GB**, exhausting Vercel Hobby's entire monthly egress ceiling. Because NEXUS routes all `<audio>` streams **directly from provider CDN to client browser**, GATEKEEP's server media egress remains strictly **$0.00 / TB**.
