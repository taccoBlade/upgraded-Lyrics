import { cleanArtistName, cleanTrackTitle, isLikelyTrackMatch } from './lrclib';

export interface OpenBpmQueryTrack {
  id: string;
  title: string;
  artist: string;
  durationMs?: number;
  spotifyUri?: string;
  externalUrl?: string;
}

export interface OpenBpmResult {
  bpm?: number;
  musicalKey?: string;
  energy?: number;
  loudnessDb?: number;
  matchedDurationMs?: number;
  previewUrl?: string;
  source: 'reccobeats-id' | 'reccobeats-search' | 'itunes-preview';
}

interface ReccoAudioFeaturesItem {
  id?: string;
  href?: string;
  tempo?: number;
  key?: number;
  mode?: number;
  energy?: number;
  loudness?: number;
}

interface ReccoSearchTrackItem {
  id?: string;
  trackTitle?: string;
  artists?: Array<{ name?: string }>;
  durationMs?: number;
  href?: string;
}

interface ItunesSearchItem {
  trackName?: string;
  artistName?: string;
  trackTimeMillis?: number;
  previewUrl?: string;
}

const GENERIC_LABEL_RE =
  /^(?:t-?series|sony\s*music(?:\s*india)?|zee\s*music(?:\s*company)?|saregama(?:\s*music)?|tips(?:\s*official)?|speed\s*records|yrf|yash\s*raj\s*films|white\s*hill\s*music|desi\s*music\s*factory|times\s*music|eros\s*now|shemaroo|various\s*artists|unknown\s*artist|vevo)$/i;
const SPAM_MODIFIER_RE = /\b(karaoke|instrumental|tribute|cover|made famous|slowed|reverb|sped up|nightcore|8d audio|remix)\b/i;
const YT_VIEWS_NOISE_RE =
  /\s*(?:\(|\[)?\b(?:\d+(?:\.\d+)?\s*[mkb]\+?\s*views|most viewed|4k(?:\s*video)?|ultra\s*hd|hd\s*video)\b(?:\)|\])?/gi;

const PITCH_CLASS_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const MAX_CACHE_ENTRIES = 2000;
const MAX_DURATION_DRIFT_MS = 35_000;
const bpmServerCache = new Map<string, OpenBpmResult | null>();

function setServerCache(key: string, value: OpenBpmResult | null): void {
  if (bpmServerCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = bpmServerCache.keys().next().value;
    if (oldest !== undefined) bpmServerCache.delete(oldest);
  }
  bpmServerCache.set(key, value);
}

export function clearOpenBpmCache(): void {
  bpmServerCache.clear();
}

export function extractSpotifyTrackId(track: Pick<OpenBpmQueryTrack, 'id' | 'spotifyUri' | 'externalUrl'>): string | null {
  const sources = [track.spotifyUri, track.externalUrl, track.id];
  for (const raw of sources) {
    if (!raw) continue;
    const uriMatch = raw.match(/spotify:track:([A-Za-z0-9]{22})/);
    if (uriMatch) return uriMatch[1];
    const urlMatch = raw.match(/open\.spotify\.com\/track\/([A-Za-z0-9]{22})/);
    if (urlMatch) return urlMatch[1];
    const prefixed = raw.match(/^(?:sp_|spotify[_:])([A-Za-z0-9]{22})$/);
    if (prefixed) return prefixed[1];
  }
  return null;
}

export function pitchClassModeToKeyName(pitchClass?: number | null, mode?: number | null): string | undefined {
  if (typeof pitchClass !== 'number' || !Number.isInteger(pitchClass) || pitchClass < 0 || pitchClass > 11) {
    return undefined;
  }
  const tonic = PITCH_CLASS_NAMES[pitchClass];
  if (!tonic) return undefined;
  if (mode === 0) return `${tonic} Minor`;
  if (mode === 1) return `${tonic} Major`;
  return undefined;
}

function normalizeBpmQuery(rawTitle: string, rawArtist: string): { title: string; artist: string; matchArtist: string } {
  const withoutViews = rawTitle.replace(YT_VIEWS_NOISE_RE, ' ').replace(/\s+/g, ' ').trim();
  let title = cleanTrackTitle(withoutViews) || withoutViews;
  const cleanedRawArtist = rawArtist.replace(/\s*-\s*Topic$/i, '').trim();
  const singleArtist = cleanArtistName(cleanedRawArtist).trim();
  const isLabel = !singleArtist || GENERIC_LABEL_RE.test(singleArtist) || GENERIC_LABEL_RE.test(cleanedRawArtist);
  let artist = isLabel ? '' : singleArtist;
  let matchArtist = isLabel ? '' : cleanedRawArtist;

  const segments = withoutViews.split(/\s*[|]\s*|\s+-\s+/).map((s) => s.trim()).filter(Boolean);
  if (segments.length >= 2) {
    title = cleanTrackTitle(segments[0]) || segments[0];
    if (!artist) {
      const segRaw = segments[1].replace(/\s*-\s*Topic$/i, '').trim();
      const segArtist = cleanArtistName(segRaw).trim();
      if (segArtist && !GENERIC_LABEL_RE.test(segArtist) && segRaw.length <= 60) {
        artist = segArtist;
        matchArtist = segRaw;
      }
    }
  }
  return { title, artist, matchArtist };
}

function hasDisallowedModifier(expectedTitle: string, candidateTitle: string): boolean {
  const expLower = expectedTitle.toLocaleLowerCase();
  const candLower = candidateTitle.toLocaleLowerCase();
  const match = candLower.match(SPAM_MODIFIER_RE);
  if (!match) return false;
  return !expLower.includes(match[1].toLocaleLowerCase());
}

function normTokens(value: string): string {
  return value.toLocaleLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function scoreDurationMatch(candidateDurationMs?: number, expectedDurationMs?: number): number {
  if (!expectedDurationMs || expectedDurationMs <= 0 || !candidateDurationMs || candidateDurationMs <= 0) {
    return 0.55;
  }
  const diffMs = Math.abs(candidateDurationMs - expectedDurationMs);
  if (diffMs > MAX_DURATION_DRIFT_MS) return -1;
  if (diffMs <= 4_000) return 1.0;
  if (diffMs <= 10_000) return 0.85;
  if (diffMs <= 20_000) return 0.65;
  return 0.4;
}

function pickBestMatchedCandidate<T extends { title?: string; artist?: string; durationMs?: number }>(
  candidates: readonly T[],
  expectedTitle: string,
  expectedArtist: string,
  expectedDurationMs?: number
): T | null {
  let best: T | null = null;
  let bestScore = -Infinity;

  for (const cand of candidates) {
    const candTitle = cand.title?.trim() ?? '';
    if (!candTitle || hasDisallowedModifier(expectedTitle, candTitle)) continue;

    const candArtist = cand.artist?.trim() ?? '';
    const titleArtistOk = expectedArtist
      ? isLikelyTrackMatch(expectedTitle, expectedArtist, candTitle, candArtist)
      : normTokens(cleanTrackTitle(candTitle)) === normTokens(expectedTitle) ||
        normTokens(cleanTrackTitle(candTitle)).includes(normTokens(expectedTitle));
    if (!titleArtistOk) continue;

    const durationScore = scoreDurationMatch(cand.durationMs, expectedDurationMs);
    if (durationScore < 0) continue;

    const exactTitleBonus = normTokens(cleanTrackTitle(candTitle)) === normTokens(expectedTitle) ? 0.25 : 0;
    const total = durationScore + exactTitleBonus;
    if (total > bestScore) {
      bestScore = total;
      best = cand;
    }
  }

  return best;
}

function normalizeTempo(rawTempo?: number): number | undefined {
  if (typeof rawTempo !== 'number' || !Number.isFinite(rawTempo) || rawTempo < 30 || rawTempo > 240) {
    return undefined;
  }
  return Math.round(rawTempo);
}

function featureItemToResult(
  item: ReccoAudioFeaturesItem,
  source: 'reccobeats-id' | 'reccobeats-search',
  matchedDurationMs?: number
): OpenBpmResult | null {
  const bpm = normalizeTempo(item.tempo);
  if (!bpm) return null;
  return {
    bpm,
    musicalKey: pitchClassModeToKeyName(item.key, item.mode),
    energy: typeof item.energy === 'number' && Number.isFinite(item.energy) ? Number(item.energy.toFixed(3)) : undefined,
    loudnessDb: typeof item.loudness === 'number' && Number.isFinite(item.loudness) ? Number(item.loudness.toFixed(2)) : undefined,
    matchedDurationMs,
    source,
  };
}

function buildTimedSignal(signal?: AbortSignal, timeoutMs = 3500): AbortSignal {
  if (signal && typeof AbortSignal.any === 'function') {
    return AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
  }
  return AbortSignal.timeout(timeoutMs);
}

export async function lookupReccoBeatsByIds(
  ids: readonly string[],
  signal?: AbortSignal
): Promise<Map<string, OpenBpmResult>> {
  const out = new Map<string, OpenBpmResult>();
  const cleanIds = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
  if (!cleanIds.length || signal?.aborted) return out;

  for (let i = 0; i < cleanIds.length; i += 35) {
    if (signal?.aborted) break;
    const chunk = cleanIds.slice(i, i + 35);
    try {
      const url = `https://api.reccobeats.com/v1/audio-features?ids=${encodeURIComponent(chunk.join(','))}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: buildTimedSignal(signal, 4000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { content?: ReccoAudioFeaturesItem[] };
      const items = Array.isArray(json.content) ? json.content : [];
      for (const item of items) {
        const result = featureItemToResult(item, 'reccobeats-id');
        if (!result) continue;
        if (item.id) out.set(item.id, result);
        const spMatch = item.href?.match(/open\.spotify\.com\/track\/([A-Za-z0-9]{22})/);
        if (spMatch?.[1]) out.set(spMatch[1], result);
      }
    } catch {
      // Non-fatal: individual tracks can still try search + preview fallback
    }
  }
  return out;
}

async function searchReccoBeatsMatchId(
  rawTitle: string,
  rawArtist: string,
  expectedDurationMs?: number,
  signal?: AbortSignal
): Promise<{ reccoId: string; durationMs?: number } | null> {
  const { title, matchArtist } = normalizeBpmQuery(rawTitle, rawArtist);
  if (!title || signal?.aborted) return null;

  try {
    // ReccoBeats /v1/track/search matches trackTitle substring only; combining artist in searchText yields 0 results.
    const res = await fetch(
      `https://api.reccobeats.com/v1/track/search?searchText=${encodeURIComponent(title)}&size=15`,
      {
        headers: { Accept: 'application/json' },
        signal: buildTimedSignal(signal, 3000),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { content?: ReccoSearchTrackItem[] };
    const candidates = (Array.isArray(json.content) ? json.content : []).map((item) => ({
      id: item.id,
      title: item.trackTitle,
      artist: (item.artists || []).map((a) => a.name).filter(Boolean).join(', '),
      durationMs: item.durationMs,
    }));

    const best = pickBestMatchedCandidate(candidates, title, matchArtist, expectedDurationMs);
    return best?.id ? { reccoId: best.id, durationMs: best.durationMs } : null;
  } catch {
    return null;
  }
}

export async function searchReccoBeatsTrack(
  rawTitle: string,
  rawArtist: string,
  expectedDurationMs?: number,
  signal?: AbortSignal
): Promise<OpenBpmResult | null> {
  const matched = await searchReccoBeatsMatchId(rawTitle, rawArtist, expectedDurationMs, signal);
  if (!matched) return null;
  const byId = await lookupReccoBeatsByIds([matched.reccoId], signal);
  const feat = byId.get(matched.reccoId);
  if (!feat) return null;
  return {
    ...feat,
    source: 'reccobeats-search',
    matchedDurationMs: matched.durationMs ?? feat.matchedDurationMs,
  };
}

export async function searchItunesPreviewWithDurationMatch(
  rawTitle: string,
  rawArtist: string,
  expectedDurationMs?: number,
  signal?: AbortSignal
): Promise<OpenBpmResult | null> {
  const { title, artist, matchArtist } = normalizeBpmQuery(rawTitle, rawArtist);
  if (!title || signal?.aborted) return null;
  const term = artist ? `${title} ${artist}` : title;

  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=8`,
      {
        headers: { Accept: 'application/json' },
        signal: buildTimedSignal(signal, 2800),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { results?: ItunesSearchItem[] };
    const candidates = (Array.isArray(json.results) ? json.results : []).map((item) => ({
      title: item.trackName,
      artist: item.artistName,
      durationMs: item.trackTimeMillis,
      previewUrl: item.previewUrl?.replace(/^http:\/\//i, 'https://'),
    }));

    const best = pickBestMatchedCandidate(
      candidates.filter((c) => Boolean(c.previewUrl)),
      title,
      matchArtist,
      expectedDurationMs
    );
    if (!best?.previewUrl) return null;

    return {
      matchedDurationMs: best.durationMs,
      previewUrl: best.previewUrl,
      source: 'itunes-preview',
    };
  } catch {
    return null;
  }
}

function buildCacheKey(track: OpenBpmQueryTrack): string {
  const durBucket = track.durationMs ? Math.round(track.durationMs / 2000) : 0;
  return `${track.title.toLowerCase().trim()}::${track.artist.toLowerCase().trim()}::${durBucket}`;
}

export async function resolveOpenBpmBatch(
  tracks: readonly OpenBpmQueryTrack[],
  signal?: AbortSignal
): Promise<Record<string, OpenBpmResult>> {
  const results: Record<string, OpenBpmResult> = {};
  if (!tracks.length || signal?.aborted) return results;

  const missing: OpenBpmQueryTrack[] = [];
  const spotifyIdMap = new Map<string, OpenBpmQueryTrack[]>();

  for (const track of tracks.slice(0, 25)) {
    const key = buildCacheKey(track);
    if (bpmServerCache.has(key)) {
      const cached = bpmServerCache.get(key);
      if (cached) results[track.id] = cached;
      continue;
    }
    const spId = extractSpotifyTrackId(track);
    if (spId) {
      const list = spotifyIdMap.get(spId) ?? [];
      list.push(track);
      spotifyIdMap.set(spId, list);
    } else {
      missing.push(track);
    }
  }

  // Run Spotify ID batch features + ReccoBeats title search (parallel up to 8) concurrently so server latency stays < 4s.
  const searchBatch = missing.slice(0, 8);
  const [byId, searchMatches] = await Promise.all([
    spotifyIdMap.size > 0 ? lookupReccoBeatsByIds([...spotifyIdMap.keys()], signal) : Promise.resolve(new Map<string, OpenBpmResult>()),
    Promise.all(
      searchBatch.map(async (track) => ({
        track,
        matched: await searchReccoBeatsMatchId(track.title, track.artist, track.durationMs, signal),
      }))
    ),
  ]);

  const unresolvedAfterSpotify: OpenBpmQueryTrack[] = [];
  for (const [spId, spTracks] of spotifyIdMap.entries()) {
    const hit = byId.get(spId);
    if (hit) {
      for (const t of spTracks) {
        results[t.id] = hit;
        setServerCache(buildCacheKey(t), hit);
      }
    } else {
      unresolvedAfterSpotify.push(...spTracks);
    }
  }

  // Batch fetch audio-features for all matched ReccoBeats search IDs in ONE HTTP call.
  const matchedReccoEntries = searchMatches.filter((m): m is { track: OpenBpmQueryTrack; matched: { reccoId: string; durationMs?: number } } => Boolean(m.matched));
  const reccoIdsToFetch = matchedReccoEntries.map((m) => m.matched.reccoId);
  const searchedFeatures =
    reccoIdsToFetch.length > 0 && !signal?.aborted
      ? await lookupReccoBeatsByIds(reccoIdsToFetch, signal)
      : new Map<string, OpenBpmResult>();

  const needsItunesFallback: OpenBpmQueryTrack[] = [...unresolvedAfterSpotify.slice(0, 4)];
  for (const item of searchMatches) {
    const feat = item.matched ? searchedFeatures.get(item.matched.reccoId) : undefined;
    if (feat) {
      const resolved: OpenBpmResult = {
        ...feat,
        source: 'reccobeats-search',
        matchedDurationMs: item.matched?.durationMs ?? feat.matchedDurationMs,
      };
      results[item.track.id] = resolved;
      setServerCache(buildCacheKey(item.track), resolved);
    } else {
      needsItunesFallback.push(item.track);
    }
  }

  // Parallel iTunes duration-matched CORS preview fallback ONLY for remaining unresolved tracks.
  await Promise.all(
    needsItunesFallback.slice(0, 8).map(async (track) => {
      if (signal?.aborted) return;
      const key = buildCacheKey(track);
      const itunes = await searchItunesPreviewWithDurationMatch(track.title, track.artist, track.durationMs, signal);
      if (itunes) {
        results[track.id] = itunes;
        setServerCache(key, itunes);
      } else {
        setServerCache(key, null);
      }
    })
  );

  return results;
}
