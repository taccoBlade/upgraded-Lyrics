# NEXUS — Track Identity Model (`src/engine/nexus/identity/`)

**Status**: `Implemented` & `Tested`

---

## 1. Core Design: Separating Work, Recording & Stream Source

Hardcoding provider IDs (`monochrome:123456`) as a track's permanent identity caused saved playlists and history to break when `tracks.monochrome.st` went offline. NEXUS splits track identity into three distinct concepts:

1. **Canonical Recording (`CanonicalTrack`)**: Represents a specific recorded performance (studio album version, live concert cut, remix, slowed+reverb edit, instrumental, acoustic, or cover) anchored by immutable external identifiers (`isrc`, `mbid`, `spotifyId`) and normalized textual/temporal signatures (`title`, `primaryArtist`, `album`, `durationMs`, `versionType`).
2. **External Identifier Provenance (`ExternalTrackIds`)**: Multi-valued map preserving legacy and third-party references (`isrc`, `mbid`, `spotifyId`, `audiusId`, `jamendoId`, `legacyMonochromeId`) without letting any single upstream ID dictate playback permanently.
3. **Resolvable Audio Source Binding (`SourceBinding`)**: Ephemeral or semi-persistent mapping from a `CanonicalTrack` to an eligible audio adapter (`providerId`, `providerTrackId`, `confidence`, `verifiedAt`). Re-bound on demand if an upstream shuts down.

---

## 2. Canonical Recording Schema

```ts
export type RecordingVersionType =
  | 'studio'
  | 'live'
  | 'acoustic'
  | 'remaster'
  | 'remix'
  | 'cover'
  | 'slowed'
  | 'sped_up'
  | 'instrumental'
  | 'karaoke'
  | 'radio_edit'
  | 'demo';

export interface CanonicalTrack {
  readonly canonicalId: string;
  readonly title: string;
  readonly normalizedTitle: string;
  readonly primaryArtist: string;
  readonly artists: readonly string[];
  readonly normalizedArtist: string;
  readonly album: string;
  readonly durationMs: number;
  readonly versionType: RecordingVersionType;
  readonly isExplicit?: boolean;
  readonly language?: string;
  readonly genres: readonly string[];
  readonly ids: ExternalTrackIds;
  readonly artworkUrl?: string;
  readonly sourceRefs: readonly SourceBinding[];
  readonly availabilityStatus:
    | 'playable'
    | 'metadata_only'
    | 'provider_unavailable'
    | 'auth_required';
}
```

---

## 3. Version Classifier & Multilingual Normalization

### 3.1 `versionClassifier.ts`
Scans title and album strings with anchored word-boundary detectors to prevent false mismatches:
- `live` (`live at`, `unplugged` [contextually acoustic/live], `concert`, `session`)
- `slowed` (`slowed`, `slowed + reverb`, `reverb mix`)
- `sped_up` (`sped up`, `nightcore`, `8d audio`)
- `cover` (`cover`, `tribute`, `piano version`, `guitar cover`, `violin`, `fingerstyle`)
- `karaoke` (`karaoke`, `backing track`, `in the style of`)
- `remix` (`remix`, `vip`, `bootleg`, `rework`, `flip`, `club mix`)
- `instrumental` (`instrumental`, `acapella` treated carefully)
- `remaster` (`remaster`, `remastered`, `2021 mix` — compatible with `studio` when duration matches within tight bounds!)

### 3.2 `normalize.ts`
- **Noise stripping**: Removes noise tokens (`[Official Video]`, `[Official Audio]`, `(Lyrics)`, `- From "..."`, `[Explicit]`, featuring suffixes) into a clean title while capturing extracted featured artists separately.
- **Unicode & South Asian Latin Transliteration**: Folds diacritics (`NFD`), normalizes punctuation/conjunctions (`&`/`feat`/`ft`/`x`), and builds phonetic comparison keys handling Hindi/Punjabi/Gujarati transliteration variants (`aa->a`, `ee->i`, `oo->u`, `ph->f`, `sh->s`, `w->v`) without discarding exact-match bonuses.
