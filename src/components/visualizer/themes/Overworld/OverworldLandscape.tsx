'use client';

import React, { useEffect, useRef } from 'react';
import { BiomeConfig, TimeOfDay } from './types';

interface OverworldLandscapeProps {
  biome?: BiomeConfig;
  timeOfDay?: TimeOfDay;
  progress?: number; // 0 to 1
  isPlaying?: boolean;
  mousePos?: { x: number; y: number };
}

export const OverworldLandscape: React.FC<OverworldLandscapeProps> = ({
  mousePos = { x: 0, y: 0 },
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mousePosRef = useRef(mousePos);

  useEffect(() => {
    mousePosRef.current = mousePos;
  }, [mousePos]);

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

  // Smooth lerped camera offsets for cinematic 3D perspective parallax
  const cameraRef = useRef({
    rotX: 0,
    rotY: 0,
    panX: 0,
    panY: 0,
  });

  useEffect(() => {
    let animId: number;
    let time = 0;

    const render = () => {
      time += 0.016;

      const currentMouse = mousePosRef.current || { x: 0, y: 0 };
      const targetRotX = -currentMouse.y * 2.5;
      const targetRotY = currentMouse.x * 3.5;
      const targetPanX = -currentMouse.x * 16.0;
      const targetPanY = -currentMouse.y * 10.0;

      // Gentle organic breathing float
      const idleFloatX = Math.sin(time * 0.4) * 2.5;
      const idleFloatY = Math.cos(time * 0.3) * 1.8;

      const cam = cameraRef.current;
      cam.rotX += (targetRotX - cam.rotX) * 0.06;
      cam.rotY += (targetRotY - cam.rotY) * 0.06;
      cam.panX += (targetPanX + idleFloatX - cam.panX) * 0.06;
      cam.panY += (targetPanY + idleFloatY - cam.panY) * 0.06;

      if (stageRef.current) {
        stageRef.current.style.transform = `perspective(1200px) rotateX(${cam.rotX.toFixed(3)}deg) rotateY(${cam.rotY.toFixed(3)}deg) translate3d(${cam.panX.toFixed(2)}px, ${cam.panY.toFixed(2)}px, 0) scale(1.05)`;
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, []);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none select-none bg-[#0a050f]"
    >
      {/* 3D-TRANSFORMED STAGE (Live loop video moves in lockstep 3D perspective parallax) */}
      <div
        ref={stageRef}
        className="absolute inset-[-4%] w-[108%] h-[108%] will-change-transform"
        style={{
          transform: 'perspective(1200px) rotateX(0deg) rotateY(0deg) translate3d(0px, 0px, 0) scale(1.05)',
        }}
      >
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
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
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
      </div>
    </div>
  );
};

export default OverworldLandscape;
