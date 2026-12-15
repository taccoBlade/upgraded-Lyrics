'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { smoothstep, easeInOutSine, type HiddenWorldSceneState } from '@/engine/hiddenWorlds';
import { FlowArtworkMorph } from '../../flow/FlowArtworkMorph';

interface OverworldLandscapeProps {
  albumArt?: string;
  albumName?: string;
  lucidScene?: HiddenWorldSceneState | null;
}

export const OverworldLandscape: React.FC<OverworldLandscapeProps> = ({
  albumArt,
  albumName,
  lucidScene,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const compact = window.matchMedia('(max-width: 900px)').matches || connection?.saveData;
    const src = compact ? '/themes/overworld/cabin-720p.mp4' : '/themes/overworld/cabin-1080p.mp4';

    function updatePlayback() {
      if (!video) return;
      if (reducedMotion.matches) {
        if (video.hasAttribute('src')) {
          video.removeAttribute('src');
          video.load();
        }
        return;
      }
      if (document.hidden) {
        video.pause();
        return;
      }
      if (!video.hasAttribute('src')) video.src = src;
      void video.play().catch(() => { /* The poster remains available when autoplay is blocked. */ });
    }
    updatePlayback();
    document.addEventListener('visibilitychange', updatePlayback);
    reducedMotion.addEventListener('change', updatePlayback);
    return () => {
      document.removeEventListener('visibilitychange', updatePlayback);
      reducedMotion.removeEventListener('change', updatePlayback);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, []);

  // Subtle depth separation and single lucid anomaly without altering the original scene
  const lucid = useMemo(() => {
    if (!lucidScene) return null;
    const sec = lucidScene.elapsedMs / 1000;
    const handoff = lucidScene.phase === 'handoff' ? easeInOutSine(lucidScene.handoffProgress) : 0;
    const isReduced = lucidScene.reducedMotion;

    const pushT = isReduced ? 0 : smoothstep(1.2, 8.5, sec) * (1 - handoff);
    const bgScale = 1 + pushT * 0.045;
    const fgShiftY = pushT * 1.6;

    // One impossible detail held long enough to notice:
    // cabin window glow lingers brighter while foreground dusk cools slightly, or distant shadow drifts softly
    const windowLingerBoost =
      (lucidScene.chapter === 1 || (lucidScene.mode === 'GAP' && sec >= 2.2)) ? smoothstep(2.0, 5.5, sec) * (1 - handoff) : 0;
    const fireDimRatio = 1 - windowLingerBoost * 0.65;
    const independentShadowShiftX =
      lucidScene.chapter >= 2 && !isReduced ? Math.sin(sec * 0.22) * 14 * (1 - handoff) : 0;

    return { bgScale, fgShiftY, windowLingerBoost, fireDimRatio, independentShadowShiftX };
  }, [lucidScene]);

  return (
    <div
      className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none select-none bg-[#060c18]"
    >
      <div
        className="absolute inset-0 transition-transform duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{
          transform: lucid ? `scale(${lucid.bgScale.toFixed(4)})` : undefined,
        }}
      >
        {/* 
          LIVE MINECRAFT CINEMATIC LOOP VIDEO BACKGROUND
          Captures the full animated living winter Christmas cabin scene:
          - COZY CAMPFIRE: Dynamic living warm flame & rising smoke
          - FAITHFUL TAMED WOLF: Loyal companion beside the hearth
          - MINECRAFT CRAFTING TABLE: 3x3 grid crafting station in foreground
          - LOG CABIN ON THE RIGHT CLIFF: Illuminated Christmas cabin overlooking winter skyline
        */}
        {/* LIVE MINECRAFT CINEMATIC LOOP VIDEO BACKGROUND */}
        <video
          ref={videoRef}
          poster="/themes/overworld/cabin-poster.webp"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          className="absolute inset-0 w-full h-full object-cover max-[700px]:object-[73%_center] pointer-events-none select-none brightness-[1.06] saturate-[1.1]"
        />

        {/* 1. CRISP WINTER MIDNIGHT ATMOSPHERE (keeps full Christmas tree, wreath, and snowy skyline vivid) */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse at 50% 45%, rgba(12, 26, 48, 0.08) 0%, rgba(10, 22, 42, 0.28) 72%, rgba(6, 14, 28, 0.56) 100%)',
          }}
        />

        {/* 2. SOFT CENTER LYRIC CONTRAST CUSHION (subtle legibility scrim without hiding cabin lights) */}
        <div
          className="absolute inset-x-[14%] top-[24%] bottom-[28%] pointer-events-none rounded-3xl"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(4, 10, 22, 0.34) 0%, rgba(6, 14, 30, 0.14) 55%, transparent 80%)',
          }}
        />

        {/* 3. FROSTED WINTER WINDOW RIM VIGNETTE */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse at 50% 50%, transparent 56%, rgba(186, 230, 253, 0.12) 84%, rgba(224, 242, 254, 0.24) 100%)',
            boxShadow: 'inset 0 0 70px rgba(186, 230, 253, 0.14)',
          }}
        />

        {/* 4. SOFT BOTTOM DOCK LEGIBILITY WASH (drifts subtly in lucid depth) */}
        <div
          className="absolute inset-x-0 bottom-0 h-[32%] pointer-events-none transition-transform duration-1000 ease-out"
          style={{
            background: 'linear-gradient(to top, rgba(4, 10, 22, 0.62) 0%, rgba(6, 14, 28, 0.22) 55%, transparent 100%)',
            transform: lucid
              ? `translate3d(${lucid.independentShadowShiftX.toFixed(1)}px, ${lucid.fgShiftY.toFixed(2)}%, 0)`
              : undefined,
          }}
        />

        {/* 5. WARM CHRISTMAS TREE & HEARTH FAIRY-LIGHT SHIMMER */}
        <div
          className="absolute inset-0 pointer-events-none mix-blend-screen animate-pulse transition-all duration-1000"
          style={{
            background: `radial-gradient(ellipse at 78% 46%, rgba(251, 191, 36, ${(0.24 + (lucid?.windowLingerBoost ?? 0) * 0.2).toFixed(3)}) 0%, rgba(239, 68, 68, ${(0.08 + (lucid?.windowLingerBoost ?? 0) * 0.08).toFixed(3)}) 24%, rgba(34, 197, 94, 0.06) 40%, transparent 58%), radial-gradient(circle at 42% 72%, rgba(255, 168, 76, ${(0.14 * (lucid?.fireDimRatio ?? 1)).toFixed(3)}) 0%, transparent 34%)`,
            animationDuration: '3.8s',
          }}
        />
        {albumArt && (
          <div className="absolute left-1/2 top-1/2 aspect-video w-[max(100%,177.7778vh)] -translate-x-1/2 -translate-y-1/2 max-[700px]:hidden">
          <figure className="absolute left-[4.6%] top-[26%] max-[700px]:top-[14%] w-[7.3%] isolate" aria-label={`Album artwork: ${albumName || 'current album'}`} style={{ transform: 'perspective(700px) rotateY(8deg) rotateZ(-1deg)' }}>
            <div aria-hidden="true" className="absolute -z-10" style={{ inset: '-28% -32%', background: 'radial-gradient(ellipse, rgba(255, 166, 75, .4) 0%, rgba(242, 116, 42, .18) 35%, transparent 73%)', filter: 'blur(12px)' }} />
            <div className="relative border-[3px] sm:border-[5px] border-[#3c291d] bg-[#291b14] p-[2px]" style={{ boxShadow: 'inset 1px 1px #89634a, inset -2px -2px #130d0a, 3px 4px 6px #080408a0' }}>
              <div className="relative overflow-hidden aspect-square bg-[#db965b]" style={{ boxShadow: '0 0 9px #ffaf5b88' }}>
                <FlowArtworkMorph
                  mode="overworld"
                  className="w-full h-full"
                  imgClassName="w-full h-full object-cover"
                  imgStyle={{ filter: 'brightness(1.16) sepia(.14) saturate(.87)' }}
                />
                <div aria-hidden="true" className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse at 50% 44%, rgba(255, 214, 148, .24), rgba(255, 156, 75, .06) 70%, rgba(73, 34, 14, .14))', boxShadow: 'inset 0 0 9px #ffd19a55' }} />
              </div>
            </div>
          </figure>
          </div>
        )}
      </div>
    </div>
  );
};

export default OverworldLandscape;
