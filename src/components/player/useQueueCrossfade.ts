'use client';

import { coverProgress } from '../visualizer/useCoverDissolve';
import { useCallback, useEffect, useRef } from 'react';
import { getSharedSoundCore } from '@/engine/sound';
import { resolveNextPreloadTrack } from '@/engine/catalog/streamFallback';
import { usePlayerStore } from '@/stores/usePlayerStore';

type Fade = {
  incoming: HTMLAudioElement;
  outgoing: HTMLAudioElement;
  target: string;
  src: string;
  seconds: number;
  start: number | null;
  promoted: boolean;
  paused: boolean;
  generation: number;
};

export function useQueueCrossfade(
  spare: React.RefObject<HTMLAudioElement | null>,
  adopt: (id: string, src: string) => void,
) {
  const fade = useRef<Fade | null>(null);
  const failed = useRef('');
  const cancel = useCallback(() => {
    const pair = fade.current;
    fade.current = null;
    if (!pair) return;
    getSharedSoundCore().settleDecks();
    const retired = pair.promoted ? pair.outgoing : pair.incoming;
    retired.pause();
    retired.removeAttribute('src');
    retired.load();
    usePlayerStore.setState({ crossfadeOwner: null, crossfadeArtwork: null });
  }, []);

  useEffect(() => {
    const unsub = usePlayerStore.subscribe((s, prev) => {
      const pair = fade.current;
      if (
        pair &&
        pair.start !== null &&
        s.isPlaying !== prev.isPlaying &&
        s.currentTrack === prev.currentTrack &&
        s.mode === prev.mode &&
        s.seekTarget === null
      ) {
        const generation = ++pair.generation;
        const progress = Math.min(
          0.999,
          Math.max(0, (pair.incoming.currentTime - pair.start) / pair.seconds),
        );
        if (!s.isPlaying) {
          pair.paused = true;
          getSharedSoundCore().freezeMix(pair.incoming, progress);
        } else {
          void Promise.all([pair.outgoing.play(), pair.incoming.play()])
            .then(() => {
              if (fade.current !== pair || generation !== pair.generation)
                return;
              const remaining =
                pair.outgoing.duration - pair.outgoing.currentTime;
              if (
                !getSharedSoundCore().mixDecks(
                  pair.incoming,
                  remaining,
                  progress,
                )
              ) {
                cancel();
                return;
              }
              pair.paused = false;
            })
            .catch(() => {
              if (fade.current === pair && generation === pair.generation)
                cancel();
            });
        }
        return;
      }
      if (
        s.currentTrack.id !== prev.currentTrack.id ||
        s.currentTrack.audioSrc !== prev.currentTrack.audioSrc ||
        s.queue !== prev.queue ||
        s.crossfadeSeconds !== prev.crossfadeSeconds ||
        s.seekTarget !== prev.seekTarget ||
        s.repeatMode !== prev.repeatMode ||
        s.isPlaying !== prev.isPlaying ||
        s.mode !== prev.mode
      ) {
        failed.current = '';
        if (
          fade.current?.promoted &&
          s.currentTrack.id === fade.current.target &&
          s.crossfadeOwner === fade.current.target &&
          s.currentTrack !== prev.currentTrack
        )
          return;
        cancel();
      }
    });
    return () => {
      unsub();
      cancel();
    };
  }, [cancel]);

  return useCallback(() => {
    const s = usePlayerStore.getState();
    if (
      !s.crossfadeSeconds ||
      !s.isPlaying ||
      s.mode !== 'demo' ||
      s.seekTarget !== null
    )
      return;
    const core = getSharedSoundCore();
    const pair = fade.current;
    if (pair) {
      if (pair.paused) return;
      if (
        pair.incoming.error ||
        pair.incoming.readyState < 2 ||
        pair.incoming.ended
      ) {
        failed.current = pair.src;
        cancel();
        return;
      }
      if (pair.start === null) return;
      const elapsed = pair.incoming.currentTime - pair.start;
      coverProgress.set(Math.min(1, elapsed / pair.seconds));
      if (
        !pair.promoted &&
        (elapsed >= pair.seconds / 2 || pair.outgoing.ended)
      ) {
        pair.promoted = true;
        core.promoteDeck(pair.incoming);
        adopt(pair.target, pair.src);
        s.advanceQueue(Math.round(pair.incoming.currentTime * 1000));
      }
      if (pair.outgoing.ended || elapsed >= pair.seconds) cancel();
      return;
    }
    const outgoing = core.getActiveElement();
    const incoming = core.standby(spare.current);
    if (
      !incoming ||
      !outgoing ||
      incoming === outgoing ||
      outgoing.paused ||
      outgoing.seeking ||
      !Number.isFinite(outgoing.duration) ||
      !core.canMix()
    )
      return;
    if (s.isBuffering || s.queue[s.queueIndex]?.id !== s.currentTrack.id) return;
    const remaining = outgoing.duration - outgoing.currentTime;
    if (remaining <= 0 || remaining > s.crossfadeSeconds + 12) return;
    const next = resolveNextPreloadTrack(s.queue, s.queueIndex, s.repeatMode);
    const src = next?.audioSrc ?? next?.stream?.streamUrl;
    if (
      !next ||
      !src ||
      next.id === s.currentTrack.id ||
      src === failed.current ||
      next.stream?.isPermitted === false ||
      next.stream?.requiresCORS === false ||
      src.startsWith('https://tracks.monochrome.st')
    )
      return;
    if (incoming.getAttribute('src') !== src) {
      incoming.crossOrigin = 'anonymous';
      incoming.src = src;
      return;
    }
    if (incoming.error) {
      failed.current = src;
      return;
    }
    const seconds = Math.min(
      s.crossfadeSeconds,
      outgoing.duration / 2,
      incoming.duration / 2,
    );
    if (
      !Number.isFinite(seconds) ||
      remaining > seconds ||
      remaining < 0.12 ||
      incoming.readyState < 3 ||
      !incoming.buffered.length || incoming.buffered.start(0) > 0.05 || incoming.buffered.end(0) < remaining
    )
      return;
    const transition: Fade = {
      incoming,
      outgoing,
      target: next.id,
      src,
      seconds: remaining,
      start: null,
      promoted: false,
      paused: false,
      generation: 0,
    };
    fade.current = transition;
    incoming.currentTime = 0;
    incoming.muted = true;
    void incoming
      .play()
      .then(() => {
        if (fade.current !== transition) return;
        transition.seconds = outgoing.duration - outgoing.currentTime;
        if (!core.mixDecks(incoming, transition.seconds))
          throw new Error('Mixer unavailable');
        transition.start = incoming.currentTime;
        incoming.muted = false;
        coverProgress.set(0);
        usePlayerStore.setState({
          crossfadeArtwork: {
            from: s.currentTrack.albumArt,
            url: next.albumArt,
            seconds: transition.seconds,
          },
        });
      })
      .catch(() => {
        if (fade.current === transition) {
          failed.current = src;
          cancel();
        }
      });
  }, [adopt, cancel, spare]);
}
