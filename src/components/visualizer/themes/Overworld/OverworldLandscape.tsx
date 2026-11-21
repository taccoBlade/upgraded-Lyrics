'use client';

import React, { useEffect, useRef } from 'react';
import { BiomeConfig, TimeOfDay } from './types';

interface OverworldLandscapeProps {
  biome?: BiomeConfig;
  timeOfDay?: TimeOfDay;
  progress?: number; // 0 to 1
  isPlaying?: boolean;
  albumArt?: string;
  albumName?: string;
}

export const OverworldLandscape: React.FC<OverworldLandscapeProps> = ({
  albumArt,
  albumName,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Ensure video autoplays and seamlessly loops without interruption
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = true;
    video.playsInline = true;
    video.loop = true;

    const playPromise = video.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {
        // Handled silently for standard browser autoplay policy
      });
    }
  }, []);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none select-none bg-[#0a050f]"
    >
      <div className="absolute inset-0">
        {/* 
          LIVE MINECRAFT CINEMATIC LOOP VIDEO BACKGROUND (Zero particle clutter, pure video fidelity)
          Captures the full animated living scene:
          - COZY CAMPFIRE: Dynamic living warm flame & rising smoke
          - FAITHFUL TAMED WOLF: Loyal companion sitting beside the campfire
          - MINECRAFT CRAFTING TABLE: 3x3 grid crafting station in foreground
          - LOG CABIN ON THE RIGHT CLIFF: Distant cozy illuminated wooden cabin overlooking sunset
        */}
        {/* LIVE MINECRAFT CINEMATIC LOOP VIDEO BACKGROUND */}
        <video
          ref={videoRef}
          src="/themes/overworld/overworld-loop.mp4"
          poster="/themes/overworld/minecraft-cinematic-sunset.jpg"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          className="absolute inset-0 w-full h-full object-cover max-[700px]:object-left pointer-events-none select-none"
          style={{
            filter: 'contrast(108%) saturate(115%) brightness(82%)',
          }}
        />

        {/* 1. CINEMATIC COLOR GRADE (Lo-Fi Atmospheric Twilight Wash) */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse at 50% 45%, rgba(18, 12, 32, 0.25) 0%, rgba(10, 6, 20, 0.65) 70%, rgba(5, 2, 12, 0.92) 100%)',
          }}
        />

        {/* 2. DYNAMIC CENTER LYRIC BACKDROP GLOW (Soft atmospheric scrim behind lyrics stage) */}
        <div
          className="absolute inset-x-[15%] top-[25%] bottom-[30%] pointer-events-none rounded-3xl"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(0, 0, 0, 0.45) 0%, rgba(10, 8, 20, 0.25) 55%, transparent 80%)',
            backdropFilter: 'blur(3.5px)',
            WebkitBackdropFilter: 'blur(3.5px)',
            maskImage: 'radial-gradient(ellipse at center, black 40%, transparent 85%)',
            WebkitMaskImage: 'radial-gradient(ellipse at center, black 40%, transparent 85%)',
          }}
        />

        {/* 3. CINEMATIC GRADIENT VIGNETTE */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse at 50% 50%, transparent 45%, rgba(4, 2, 8, 0.55) 80%, rgba(2, 1, 5, 0.85) 100%)',
          }}
        />

        {/* 4. SOFT HORIZON & BOTTOM DOCK HAZE */}
        <div
          className="absolute inset-x-0 bottom-0 h-[38%] pointer-events-none"
          style={{
            background: 'linear-gradient(to top, rgba(6, 3, 10, 0.85) 0%, rgba(8, 4, 14, 0.4) 60%, transparent 100%)',
          }}
        />
        {albumArt && (
          <div className="absolute left-1/2 top-1/2 aspect-video w-[max(100%,177.7778vh)] -translate-x-1/2 -translate-y-1/2 max-[700px]:left-0 max-[700px]:translate-x-0">
          <figure className="absolute left-[4.6%] top-[26%] max-[700px]:top-[14%] w-[7.3%] isolate" aria-label={`Album artwork: ${albumName || 'current album'}`} style={{ transform: 'perspective(700px) rotateY(8deg) rotateZ(-1deg)' }}>
            <div aria-hidden="true" className="absolute -z-10" style={{ inset: '-28% -32%', background: 'radial-gradient(ellipse, rgba(255, 166, 75, .4) 0%, rgba(242, 116, 42, .18) 35%, transparent 73%)', filter: 'blur(12px)' }} />
            <div className="relative border-[3px] sm:border-[5px] border-[#3c291d] bg-[#291b14] p-[2px]" style={{ boxShadow: 'inset 1px 1px #89634a, inset -2px -2px #130d0a, 3px 4px 6px #080408a0' }}>
              <div className="relative overflow-hidden aspect-square bg-[#db965b]" style={{ boxShadow: '0 0 9px #ffaf5b88' }}>
                <img src={albumArt} alt="" className="w-full h-full object-cover" style={{ filter: 'brightness(1.16) sepia(.14) saturate(.87)' }} />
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
