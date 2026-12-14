# GATEKEEP. FLOW — Contextual Scoring & Bounded Reranker (Phase 2)

**Module**: `src/engine/flow/context/ContextRanker.ts` (`rankAutoplayCandidates`, `extractTrackContextProfile`, `computeTransitionMusicalScore`)  
**Store Hook**: `usePlayerStore.getState().enqueueAutoplayTail`  
**Discovery Hook**: `src/components/catalog/SearchDiscoveryDrawer.tsx`

## Three-Stage Evaluation Pipeline

### Stage A — Bounded Pool Filtering
- Bounded strictly to `DEFAULT_FLOW_PRESET.maxAutoplayPoolSize` (`12`) metadata candidates (no global catalog scan).
- Excludes current track, unavailable/non-permitted streams (`stream.isPermitted === false`), canonical title+artist/ID duplicates, and recent history repeats (last `5` played tracks).

### Stage B — Contextual Relevance (`C in [0, 1]`) & Hard Conflicts
Weighted context factors (`DEFAULT_FLOW_PRESET.contextWeights`):
- Language / multilingual fit: **30%** (explicit `flowAnalysis.language`, Unicode script detection, lexical/cultural identity markers; missing metadata stays `'unknown'` with confidence `<= 0.45`, never coerced to `'english'`).
- Genre / subgenre affinity: **25%** (multi-label regional/style tags such as `punjabi-rnb` / `punjabi-hiphop`, not generic `'pop'`).
- Mood / energy / texture: **20%**
- Artist / relatedness: **15%** (collaborators, featured artists, cluster affinity, mild consecutive primary attenuation for diversity)
- Session continuity: **10%** (seed track + recent `3–5` session history trajectory)

Hard exclusions:
- Conflicting verified languages without artist collaboration -> `HARD_LANGUAGE_CONFLICT` (`eligible = false`, `combinedScore = 0`).
- Extreme stylistic polarization (e.g., `ghazal`/`ambient` into `trap`/`edm`/`rock`) -> `HARD_STYLE_CONFLICT`.
- Context score `< 0.70` (`DEFAULT_FLOW_PRESET.minContextEligibilityScore`) -> `LOW_CONTEXT_SCORE`.
- Shortlist capped at `<= 3` highest-`C` eligible candidates (`DEFAULT_FLOW_PRESET.maxContextShortlistSize`).

### Stage C — Context-First Final Rank (`S = 0.75 * C + 0.25 * M`)
- Combines context relevance `C` with `computeTransitionMusicalScore` (`M`) strictly across the `<= 3` shortlisted candidates.
- Mix quality `M = 1.00` never overrides a context veto or promotes an excluded distractor.
- When `eligibleCount === 0`, `rankAutoplayCandidates` sets `fallbackToOriginal: true` and `recommendedStrategy: 'energy_reset'`, keeping original order without forcing a bad mix.
