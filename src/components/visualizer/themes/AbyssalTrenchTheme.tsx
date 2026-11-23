'use client';

import React, { useEffect, useRef, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { VisualizerThemeProps } from './ThemeRegistry';
import { useThemeTransition } from '../ThemeTransitionOrchestrator';
import { computeLineWordTimings, resolveWordSyncState } from '@/lib/wordSyncEngine';
import { useVirtualizedLyrics } from '@/hooks/useVirtualizedLyrics';
import { MultilingualText } from '@/lib/typographyEngine';

// =========================================================================
// Types & Entity Interfaces for Abyssal Marine Ecosystem
// =========================================================================

interface MarineSnowParticle {
  x: number;
  y: number;
  size: number;
  speedY: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  opacity: number;
  glow: boolean;
}

interface VentBubble {
  baseX: number;
  x: number;
  y: number;
  r: number;
  speed: number;
  wobbleSpeed: number;
  wobbleAmp: number;
  phase: number;
  opacity: number;
  isPopping: boolean;
  popProgress: number;
}

interface HydrothermalPlumeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  maxLife: number;
  life: number;
  color: string;
}

interface Lanternfish {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  baseSpeed: number;
  size: number;
  depth: number;
  angle: number;
  tailPhase: number;
  tailFreq: number;
  scatterTimer: number;
}

interface AnglerfishStalkNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface AnglerfishEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  facing: number; // 1 = right, -1 = left
  currentFacing: number; // For smooth turning
  scale: number;
  tailPhase: number;
  finPhase: number;
  mouthOpen: number;
  stalkNodes: AnglerfishStalkNode[];
  escaGlow: number;
  burstTimer: number;
}

interface JellyTentacleJoint {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface JellyfishEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  depth: number;
  phase: number;
  propulsionSpeed: number;
  tentacles: JellyTentacleJoint[][];
  glowHue: number;
  pulseGlow: number;
}

interface SiphonophoreNode {
  x: number;
  y: number;
  baseX: number;
  size: number;
  phase: number;
  pulseTimer: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

interface WakeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  color: string;
}

interface SubmarineSearchlight {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  originX: number;
  originY: number;
  spread: number;
  intensity: number;
}

export function AbyssalTrenchTheme({
  lyrics: propLyrics,
  onLineClick,
  className = '',
}: VisualizerThemeProps) {
  const storeLyrics = usePlayerStore((s) => s.lyrics);
  const activeLineIndex = usePlayerStore((s) => s.activeLineIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const durationMs = usePlayerStore((s) => s.currentTrack.durationMs);
  const currentTimeMs = usePlayerStore((s) => s.currentTimeMs);
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const transition = useThemeTransition();

  const activeTrack = transition?.displayedTrack || currentTrack;
  const phase = transition?.phase || 'idle';
  const rawLyrics = propLyrics || storeLyrics;
  const { visibleLyrics, localActiveIndex } = useVirtualizedLyrics(rawLyrics, 7);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hydroPressure, setHydroPressure] = useState(1092);

  const shockwavesRef = useRef<Shockwave[]>([]);
  const wakeParticlesRef = useRef<WakeParticle[]>([]);
  const bubblesRef = useRef<VentBubble[]>([]);
  const mouseRef = useRef<{
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    active: boolean;
    lastMoveTime: number;
  }>({
    x: 0,
    y: 0,
    lastX: 0,
    lastY: 0,
    active: false,
    lastMoveTime: 0,
  });
  const lastActiveWordRef = useRef(-1);
  const lyricPulseRef = useRef(0);

  // Compute word timings for the active line
  const activeLine = rawLyrics[activeLineIndex];
  const nextLineTime = rawLyrics[activeLineIndex + 1]?.timeMs;
  const wordTimings = useMemo(() => {
    return computeLineWordTimings(activeLine, nextLineTime, durationMs);
  }, [activeLine, nextLineTime, durationMs]);

  const activeSyncState = useMemo(() => {
    return resolveWordSyncState(wordTimings, currentTimeMs + syncOffsetMs);
  }, [wordTimings, currentTimeMs, syncOffsetMs]);

  // Trigger hydrodynamic shockwave & bioluminescent surge on active sung word change
  useEffect(() => {
    if (activeSyncState.activeWordIndex !== lastActiveWordRef.current) {
      lastActiveWordRef.current = activeSyncState.activeWordIndex;
      if (activeSyncState.activeWordIndex >= 0 && typeof window !== 'undefined') {
        const cx = window.innerWidth / 2;
        const cy = window.innerHeight * 0.48;
        shockwavesRef.current.push({
          x: cx,
          y: cy,
          radius: 14,
          maxRadius: Math.min(window.innerWidth, window.innerHeight) * 0.75,
          alpha: 0.95,
        });
        lyricPulseRef.current = 1.0;
      }
    }
  }, [activeSyncState.activeWordIndex]);

  // Sonar Ping Trigger
  const triggerSonarPing = () => {
    if (typeof window === 'undefined') return;
    setHydroPressure((p) => p + 3);
    shockwavesRef.current.push({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      radius: 16,
      maxRadius: Math.max(window.innerWidth, window.innerHeight) * 1.15,
      alpha: 1.0,
    });
    lyricPulseRef.current = 1.0;
  };

  // Handle pointer movements for submarine spotlight, water ripples & plankton wake
  const handlePointerMove = (e: React.PointerEvent) => {
    const prevX = mouseRef.current.x;
    const prevY = mouseRef.current.y;
    mouseRef.current.lastX = prevX;
    mouseRef.current.lastY = prevY;
    mouseRef.current.x = e.clientX;
    mouseRef.current.y = e.clientY;
    mouseRef.current.active = true;
    mouseRef.current.lastMoveTime = Date.now();

    // Check speed for swipe ripples
    const dx = e.clientX - prevX;
    const dy = e.clientY - prevY;
    const swipeDist = Math.hypot(dx, dy);

    if (swipeDist > 26 && shockwavesRef.current.length < 10) {
      shockwavesRef.current.push({
        x: e.clientX,
        y: e.clientY,
        radius: 8,
        maxRadius: 180,
        alpha: 0.65,
      });
    }

    // Interactive Bubble Popping on Pointer Touch / Swipe
    if (bubblesRef.current.length > 0) {
      for (const b of bubblesRef.current) {
        if (!b.isPopping) {
          const dist = Math.hypot(e.clientX - b.x, e.clientY - b.y);
          if (dist < b.r + 18) {
            b.isPopping = true;
            b.popProgress = 0;
          }
        }
      }
    }

    // Spawn bioluminescent wake micro-plankton at cursor
    if (wakeParticlesRef.current.length < 80) {
      for (let i = 0; i < 2; i++) {
        wakeParticlesRef.current.push({
          x: e.clientX + (Math.random() - 0.5) * 14,
          y: e.clientY + (Math.random() - 0.5) * 14,
          vx: (Math.random() - 0.5) * 0.8,
          vy: (Math.random() - 0.5) * 0.8 - 0.25,
          size: Math.random() * 2.4 + 0.8,
          alpha: 0.85,
          color: Math.random() > 0.4 ? 'rgba(0, 245, 255, ALPHA)' : 'rgba(0, 255, 180, ALPHA)',
        });
      }
    }
  };

  // Handle pointer down (water ripple & scatter)
  const handlePointerDown = (e: React.PointerEvent) => {
    shockwavesRef.current.push({
      x: e.clientX,
      y: e.clientY,
      radius: 10,
      maxRadius: 300,
      alpha: 0.9,
    });
    lyricPulseRef.current = Math.max(lyricPulseRef.current, 0.65);

    // Pop any nearby bubbles on click
    if (bubblesRef.current.length > 0) {
      for (const b of bubblesRef.current) {
        if (!b.isPopping) {
          const dist = Math.hypot(e.clientX - b.x, e.clientY - b.y);
          if (dist < b.r + 28) {
            b.isPopping = true;
            b.popProgress = 0;
          }
        }
      }
    }
  };

  // Dynamic hydrostatic pressure variance with playback
  useEffect(() => {
    const timer = setInterval(() => {
      setHydroPressure(1092 + Math.floor(Math.sin(Date.now() / 3200) * 10));
    }, 1500);
    return () => clearInterval(timer);
  }, []);

  // =========================================================================
  // Canvas 2D Mariana Hadal Trench Pelagic Simulation
  // Anglerfish, Medusa Jellies, School of Lanternfish, Searchlight, Bubbles
  // =========================================================================
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationId: number;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);

    const handleResize = () => {
      if (!canvas) return;
      const newDpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * newDpr);
      canvas.height = Math.floor(height * newDpr);
    };
    window.addEventListener('resize', handleResize);

    // -----------------------------------------------------------------------
    // 1. Marine Snow Particulate Field
    // -----------------------------------------------------------------------
    const snowCount = 85;
    const snowParticles: MarineSnowParticle[] = Array.from({ length: snowCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: Math.random() * 2.2 + 0.6,
      speedY: Math.random() * 0.45 + 0.2,
      swayAmp: Math.random() * 1.6 + 0.4,
      swayFreq: Math.random() * 0.018 + 0.005,
      phase: Math.random() * Math.PI * 2,
      opacity: Math.random() * 0.5 + 0.2,
      glow: Math.random() > 0.6,
    }));

    // -----------------------------------------------------------------------
    // 2. Rising Hydrothermal Vent Wobbling Bubbles
    // -----------------------------------------------------------------------
    const bubbleCount = 28;
    const ventXPositions = [width * 0.2, width * 0.52, width * 0.84];
    const bubbles: VentBubble[] = Array.from({ length: bubbleCount }, () => {
      const ventX = ventXPositions[Math.floor(Math.random() * ventXPositions.length)];
      const initX = ventX + (Math.random() - 0.5) * 60;
      return {
        baseX: initX,
        x: initX,
        y: height * 0.35 + Math.random() * (height * 0.65),
        r: Math.random() * 5 + 3,
        speed: Math.random() * 1.4 + 0.8,
        wobbleSpeed: Math.random() * 0.04 + 0.02,
        wobbleAmp: Math.random() * 1.5 + 0.5,
        phase: Math.random() * Math.PI * 2,
        opacity: Math.random() * 0.4 + 0.25,
        isPopping: false,
        popProgress: 0,
      };
    });
    bubblesRef.current = bubbles;

    // -----------------------------------------------------------------------
    // 3. Hydrothermal Black Smoker Smoke Plumes
    // -----------------------------------------------------------------------
    const ventPlumes: HydrothermalPlumeParticle[] = [];
    const spawnVentParticle = (sourceX: number, sourceY: number) => {
      ventPlumes.push({
        x: sourceX + (Math.random() - 0.5) * 12,
        y: sourceY,
        vx: (Math.random() - 0.5) * 0.6,
        vy: -Math.random() * 1.8 - 0.9,
        size: Math.random() * 6 + 4,
        alpha: 0.35,
        maxLife: 80 + Math.random() * 40,
        life: 0,
        color: Math.random() > 0.5 ? 'rgba(0, 180, 210, ALPHA)' : 'rgba(10, 45, 60, ALPHA)',
      });
    };

    // -----------------------------------------------------------------------
    // 4. Siphonophore Colonial Chain (Bioluminescent Pelagic Organism)
    // -----------------------------------------------------------------------
    const siphonophoreCount = 26;
    const siphonophoreNodes: SiphonophoreNode[] = Array.from({ length: siphonophoreCount }, (_, i) => ({
      x: width * 0.86 + Math.sin(i * 0.35) * 22,
      y: (height / siphonophoreCount) * i,
      baseX: width * 0.86,
      size: 4.5 + Math.sin(i * 0.45) * 2.5,
      phase: i * 0.28,
      pulseTimer: 0,
    }));

    // -----------------------------------------------------------------------
    // 5. Rainbow Iridescent Comb Jelly (Ctenophore)
    // -----------------------------------------------------------------------
    let ctenophoreX = width * 0.14;
    let ctenophoreY = height * 0.42;
    let ctenophoreTargetY = height * 0.42;

    // -----------------------------------------------------------------------
    // 6. Deep-Sea Anglerfish (Melanocetus johnsonii with physics-swaying esca)
    // -----------------------------------------------------------------------
    const anglerfish: AnglerfishEntity = {
      x: width * 0.28,
      y: height * 0.56,
      vx: 1.2,
      vy: 0,
      targetY: height * 0.56,
      facing: 1,
      currentFacing: 1,
      scale: 0.92,
      tailPhase: 0,
      finPhase: 0,
      mouthOpen: 0.15,
      stalkNodes: [
        { x: 28, y: -18, vx: 0, vy: 0 }, // Root stalk node on forehead
        { x: 14, y: -48, vx: 0, vy: 0 }, // Mid flexible stalk arch
        { x: 42, y: -34, vx: 0, vy: 0 }, // Tip node with radiant esca lure
      ],
      escaGlow: 1.0,
      burstTimer: 0,
    };

    // -----------------------------------------------------------------------
    // 7. Pulsing Semi-Transparent Deep-Sea Medusa Jellies
    // -----------------------------------------------------------------------
    const jellyfishList: JellyfishEntity[] = [
      {
        x: width * 0.72,
        y: height * 0.4,
        vx: -0.25,
        vy: -0.4,
        size: 34,
        depth: 1.0,
        phase: 0,
        propulsionSpeed: 0.024,
        tentacles: Array.from({ length: 8 }, () =>
          Array.from({ length: 10 }, () => ({ x: 0, y: 0, vx: 0, vy: 0 }))
        ),
        glowHue: 185,
        pulseGlow: 0,
      },
      {
        x: width * 0.32,
        y: height * 0.26,
        vx: 0.2,
        vy: -0.3,
        size: 24,
        depth: 0.75,
        phase: Math.PI * 0.8,
        propulsionSpeed: 0.028,
        tentacles: Array.from({ length: 6 }, () =>
          Array.from({ length: 8 }, () => ({ x: 0, y: 0, vx: 0, vy: 0 }))
        ),
        glowHue: 165,
        pulseGlow: 0,
      },
      {
        x: width * 0.88,
        y: height * 0.65,
        vx: -0.15,
        vy: -0.35,
        size: 20,
        depth: 0.6,
        phase: Math.PI * 1.4,
        propulsionSpeed: 0.03,
        tentacles: Array.from({ length: 6 }, () =>
          Array.from({ length: 8 }, () => ({ x: 0, y: 0, vx: 0, vy: 0 }))
        ),
        glowHue: 275,
        pulseGlow: 0,
      },
    ];

    // Initialize jellyfish tentacle rest positions
    for (const jelly of jellyfishList) {
      const bellWidth = jelly.size;
      const tentacleSpacing = (bellWidth * 1.6) / (jelly.tentacles.length - 1 || 1);
      for (let t = 0; t < jelly.tentacles.length; t++) {
        const rootX = -bellWidth * 0.8 + t * tentacleSpacing;
        for (let p = 0; p < jelly.tentacles[t].length; p++) {
          jelly.tentacles[t][p].x = rootX;
          jelly.tentacles[t][p].y = (p + 1) * (jelly.size * 0.42);
        }
      }
    }

    // -----------------------------------------------------------------------
    // 8. School of Bioluminescent Lanternfish (Myctophidae)
    // -----------------------------------------------------------------------
    const lanternfishCount = 20;
    const schoolCenter = {
      x: width * 0.5,
      y: height * 0.45,
      vx: 1.4,
      vy: 0.2,
    };
    const lanternfishSchool: Lanternfish[] = Array.from({ length: lanternfishCount }, (_, i) => ({
      x: schoolCenter.x + (Math.random() - 0.5) * 220,
      y: schoolCenter.y + (Math.random() - 0.5) * 120,
      vx: 1.2,
      vy: (Math.random() - 0.5) * 0.4,
      speed: 1.3 + Math.random() * 0.5,
      baseSpeed: 1.3 + Math.random() * 0.5,
      size: 14 + (i % 4) * 3,
      depth: 0.7 + (i % 3) * 0.25,
      angle: 0,
      tailPhase: Math.random() * Math.PI * 2,
      tailFreq: 0.14 + Math.random() * 0.06,
      scatterTimer: 0,
    }));

    // -----------------------------------------------------------------------
    // 9. Submarine Searchlight Beam Rig
    // -----------------------------------------------------------------------
    const searchlight: SubmarineSearchlight = {
      x: width * 0.5,
      y: height * 0.5,
      targetX: width * 0.5,
      targetY: height * 0.5,
      originX: width * 0.12,
      originY: height + 35,
      spread: 0.32,
      intensity: 0.9,
    };

    let time = 0;

    // =======================================================================
    // MAIN 60 FPS RENDER LOOP
    // =======================================================================
    const render = () => {
      time += 0.02;
      lyricPulseRef.current *= 0.95; // Smooth decay for audio pulse

      // High-DPI Context Reset & Coordinate Synchronization
      const currentDpr = Math.min(window.devicePixelRatio || 1, 2);
      ctx.save();
      ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const activePulse = lyricPulseRef.current;

      // ---------------------------------------------------------------------
      // Update Submarine Searchlight Coordinates
      // ---------------------------------------------------------------------
      const isMouseRecentlyActive =
        mouseRef.current.active && Date.now() - mouseRef.current.lastMoveTime < 2800;

      if (isMouseRecentlyActive) {
        searchlight.targetX = mouseRef.current.x;
        searchlight.targetY = mouseRef.current.y;
      } else {
        // Autonomous deep-sea reconnaissance sweep
        searchlight.targetX = width * 0.5 + Math.sin(time * 0.4) * (width * 0.36);
        searchlight.targetY = height * 0.52 + Math.cos(time * 0.55) * (height * 0.22);
      }

      searchlight.x += (searchlight.targetX - searchlight.x) * 0.075;
      searchlight.y += (searchlight.targetY - searchlight.y) * 0.075;
      searchlight.originX = width * 0.12;
      searchlight.originY = height + 30;

      const beamAngle = Math.atan2(
        searchlight.y - searchlight.originY,
        searchlight.x - searchlight.originX
      );
      const beamDist = Math.hypot(
        searchlight.x - searchlight.originX,
        searchlight.y - searchlight.originY
      );
      const maxBeamLength = Math.max(beamDist * 1.5, 960);

      // Searchlight dynamic illumination evaluator
      const getSearchlightIllumination = (px: number, py: number): number => {
        // 1. Focal spotlight pool around target cursor
        const focalDist = Math.hypot(px - searchlight.x, py - searchlight.y);
        let focalIllum = 0;
        if (focalDist < 240) {
          focalIllum = (1 - focalDist / 240) * 0.85;
        }

        // 2. Conical spotlight beam from submarine
        const dx = px - searchlight.originX;
        const dy = py - searchlight.originY;
        const dist = Math.hypot(dx, dy);
        let beamIllum = 0;
        if (dist > 15 && dist < maxBeamLength) {
          const angle = Math.atan2(dy, dx);
          let diff = Math.abs(angle - beamAngle);
          if (diff > Math.PI) diff = 2 * Math.PI - diff;
          if (diff < searchlight.spread) {
            const spreadFactor = 1 - diff / searchlight.spread;
            const distFactor = Math.max(0, 1 - dist / maxBeamLength);
            beamIllum = spreadFactor * distFactor * 0.72;
          }
        }

        return Math.min(1.0, focalIllum + beamIllum);
      };

      // ---------------------------------------------------------------------
      // LAYER 1: Deep Pelagic Hadal Abyss Water Gradient
      // ---------------------------------------------------------------------
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, 'rgba(1, 5, 16, 0.98)');
      bgGrad.addColorStop(0.45, 'rgba(1, 3, 11, 0.99)');
      bgGrad.addColorStop(1, 'rgba(0, 1, 4, 1.0)');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Distant Pelagic Indigo-Cyan Water Veil (flares with active sung vocals)
      const waterVeil = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        40,
        width * 0.5,
        height * 0.5,
        width * 0.85
      );
      waterVeil.addColorStop(0, `rgba(0, 245, 255, ${0.04 + activePulse * 0.06})`);
      waterVeil.addColorStop(0.5, `rgba(0, 160, 220, ${0.02 + activePulse * 0.03})`);
      waterVeil.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = waterVeil;
      ctx.fillRect(0, 0, width, height);

      // ---------------------------------------------------------------------
      // LAYER 2: Hydrothermal Black Smoker Plumes & Chimney Seabed with Cliffs
      // ---------------------------------------------------------------------
      // Spawn new vent smoke
      if (Math.random() < 0.6) {
        spawnVentParticle(width * 0.2, height - 70);
        spawnVentParticle(width * 0.52, height - 85);
        spawnVentParticle(width * 0.84, height - 72);
      }

      // Draw vent smoke plumes
      for (let p = ventPlumes.length - 1; p >= 0; p--) {
        const vp = ventPlumes[p];
        vp.x += vp.vx;
        vp.y += vp.vy;
        vp.size += 0.12;
        vp.life += 1;
        const currentAlpha = vp.alpha * (1 - vp.life / vp.maxLife);

        if (vp.life >= vp.maxLife) {
          ventPlumes.splice(p, 1);
          continue;
        }

        ctx.beginPath();
        ctx.arc(vp.x, vp.y, vp.size, 0, Math.PI * 2);
        ctx.fillStyle = vp.color.replace('ALPHA', currentAlpha.toFixed(3));
        ctx.fill();
      }

      // Draw Hadal Trench Rocky Basalt Seabed, Canyon Cliffs & Vent Chimneys
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, height);
      // Left Abyssal Trench Canyon Cliff Wall
      ctx.lineTo(0, height - 160);
      ctx.lineTo(width * 0.04, height - 140);
      ctx.lineTo(width * 0.08, height - 100);
      ctx.lineTo(width * 0.14, height - 85);
      // Vent 1 Chimney
      ctx.lineTo(width * 0.19, height - 105);
      ctx.lineTo(width * 0.2, height - 128);
      ctx.lineTo(width * 0.21, height - 105);
      ctx.lineTo(width * 0.34, height - 78);
      ctx.lineTo(width * 0.44, height - 92);
      // Vent 2 Chimney (Central Hadal Spire)
      ctx.lineTo(width * 0.51, height - 115);
      ctx.lineTo(width * 0.52, height - 140);
      ctx.lineTo(width * 0.53, height - 112);
      ctx.lineTo(width * 0.68, height - 75);
      ctx.lineTo(width * 0.78, height - 90);
      // Vent 3 Chimney
      ctx.lineTo(width * 0.83, height - 110);
      ctx.lineTo(width * 0.84, height - 130);
      ctx.lineTo(width * 0.85, height - 108);
      // Right Abyssal Trench Canyon Cliff Wall
      ctx.lineTo(width * 0.92, height - 95);
      ctx.lineTo(width * 0.96, height - 145);
      ctx.lineTo(width, height - 170);
      ctx.lineTo(width, height);
      ctx.closePath();

      const seabedGrad = ctx.createLinearGradient(0, height - 170, 0, height);
      seabedGrad.addColorStop(0, 'rgba(3, 14, 25, 0.96)');
      seabedGrad.addColorStop(1, 'rgba(0, 3, 8, 1.0)');
      ctx.fillStyle = seabedGrad;
      ctx.fill();

      // Seabed Basalt Rim Highlight with Dynamic Searchlight Illumination
      const seabedMidIllum = getSearchlightIllumination(searchlight.x, height - 100);
      ctx.strokeStyle = `rgba(0, 245, 255, ${0.18 + seabedMidIllum * 0.55})`;
      ctx.lineWidth = 1.4 + seabedMidIllum * 1.5;
      ctx.stroke();

      // Glowing Geothermal Fissures at Chimney Mouths
      const ventChimneys = [
        { x: width * 0.2, y: height - 128 },
        { x: width * 0.52, y: height - 140 },
        { x: width * 0.84, y: height - 130 },
      ];
      for (const vc of ventChimneys) {
        const fissureGlow = ctx.createRadialGradient(vc.x, vc.y, 2, vc.x, vc.y, 28);
        fissureGlow.addColorStop(0, `rgba(0, 255, 200, ${0.7 + activePulse * 0.3})`);
        fissureGlow.addColorStop(0.4, 'rgba(0, 180, 255, 0.28)');
        fissureGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = fissureGlow;
        ctx.beginPath();
        ctx.arc(vc.x, vc.y, 28, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // ---------------------------------------------------------------------
      // LAYER 3: Siphonophore Colonial Chain (Bioluminescent Pelagic Organism)
      // ---------------------------------------------------------------------
      ctx.save();
      ctx.beginPath();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = `rgba(0, 245, 255, ${0.22 + activePulse * 0.35})`;
      ctx.shadowColor = '#00F5FF';
      ctx.shadowBlur = 10 + activePulse * 15;

      for (let i = 0; i < siphonophoreNodes.length; i++) {
        const node = siphonophoreNodes[i];
        node.x = node.baseX + Math.sin(time + node.phase) * 32 + Math.sin(time * 0.5 + i * 0.3) * 14;
        node.y = ((node.y + 0.32) % (height + 40)) - 20;

        if (i === 0) {
          ctx.moveTo(node.x, node.y);
        } else {
          const prev = siphonophoreNodes[i - 1];
          const cx = (prev.x + node.x) / 2;
          const cy = (prev.y + node.y) / 2;
          ctx.quadraticCurveTo(prev.x, prev.y, cx, cy);
        }
      }
      ctx.stroke();

      // Siphonophore Nectophore Bells (Pulsing nodes)
      for (let i = 0; i < siphonophoreNodes.length; i++) {
        const node = siphonophoreNodes[i];
        const pulse = Math.sin(time * 2.2 + node.phase) * 0.5 + 0.5 + activePulse * 0.6;

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.size * (0.8 + pulse * 0.35), 0, Math.PI * 2);
        ctx.fillStyle =
          i % 2 === 0
            ? `rgba(0, 255, 180, ${0.45 + pulse * 0.4})`
            : `rgba(0, 220, 255, ${0.45 + pulse * 0.4})`;
        ctx.shadowColor = i % 2 === 0 ? '#00FF9D' : '#00F5FF';
        ctx.shadowBlur = 10 + pulse * 14;
        ctx.fill();

        // Trailing delicate zooid tentacles
        if (i % 3 === 0) {
          ctx.beginPath();
          ctx.moveTo(node.x, node.y);
          ctx.lineTo(
            node.x + Math.sin(time * 1.5 + i) * 18 - 14,
            node.y + 24 + Math.cos(time + i) * 10
          );
          ctx.strokeStyle = 'rgba(0, 255, 200, 0.2)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }
      ctx.restore();

      // ---------------------------------------------------------------------
      // LAYER 4: Rainbow Comb Jelly (Ctenophore)
      // ---------------------------------------------------------------------
      if (Math.random() < 0.01) {
        ctenophoreTargetY = height * 0.2 + Math.random() * (height * 0.5);
      }
      ctenophoreY += (ctenophoreTargetY - ctenophoreY) * 0.012;
      ctenophoreX = width * 0.14 + Math.sin(time * 0.7) * 35;

      const ctenoSize = 34;
      ctx.save();
      ctx.translate(ctenophoreX, ctenophoreY);

      // Translucent Medusa Bell
      ctx.beginPath();
      ctx.ellipse(0, 0, ctenoSize, ctenoSize * 1.35, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(0, 245, 255, ${0.08 + activePulse * 0.1})`;
      ctx.strokeStyle = `rgba(0, 255, 200, ${0.35 + activePulse * 0.3})`;
      ctx.lineWidth = 1.2;
      ctx.shadowColor = '#00F5FF';
      ctx.shadowBlur = 14 + activePulse * 16;
      ctx.fill();
      ctx.stroke();

      // 4 Chromatic Cilia Comb Rows (Rainbow Light Diffraction)
      const combRows = [-18, -6, 6, 18];
      for (let r = 0; r < combRows.length; r++) {
        const offset = combRows[r];
        const hue = (time * 120 + r * 60) % 360;
        ctx.beginPath();
        ctx.moveTo(offset * 0.7, -ctenoSize * 1.05);
        ctx.quadraticCurveTo(offset * 1.1, 0, offset * 0.7, ctenoSize * 1.05);
        ctx.strokeStyle = `hsla(${hue}, 100%, 72%, ${0.75 + activePulse * 0.25})`;
        ctx.lineWidth = 2.2;
        ctx.shadowColor = `hsla(${hue}, 100%, 65%, 1)`;
        ctx.shadowBlur = 12 + activePulse * 10;
        ctx.stroke();
      }
      ctx.restore();

      // ---------------------------------------------------------------------
      // LAYER 5: Schools of Bioluminescent Lanternfish (Myctophidae)
      // ---------------------------------------------------------------------
      // Move school center in organic oceanic drift
      schoolCenter.x += schoolCenter.vx;
      schoolCenter.y += schoolCenter.vy;
      if (schoolCenter.x > width + 140) schoolCenter.x = -140;
      if (schoolCenter.x < -140) schoolCenter.x = width + 140;
      if (schoolCenter.y < height * 0.2) schoolCenter.vy = Math.abs(schoolCenter.vy);
      if (schoolCenter.y > height * 0.7) schoolCenter.vy = -Math.abs(schoolCenter.vy);

      for (let i = 0; i < lanternfishSchool.length; i++) {
        const fish = lanternfishSchool[i];

        // 1. Check proximity to cursor when mouse is recently active
        const distToCursor = Math.hypot(fish.x - searchlight.targetX, fish.y - searchlight.targetY);
        if (isMouseRecentlyActive && distToCursor < 140) {
          fish.scatterTimer = 40;
          const escapeAngle = Math.atan2(fish.y - searchlight.targetY, fish.x - searchlight.targetX);
          fish.angle = escapeAngle;
          fish.speed = fish.baseSpeed * 3.2;
        }

        // 2. Check shockwaves / hydrodynamic ripples for dynamic scatter
        for (const sw of shockwavesRef.current) {
          const distToShock = Math.hypot(fish.x - sw.x, fish.y - sw.y);
          if (Math.abs(distToShock - sw.radius) < 36 && sw.alpha > 0.2) {
            fish.scatterTimer = 45;
            const shockAngle = Math.atan2(fish.y - sw.y, fish.x - sw.x);
            fish.angle = shockAngle;
            fish.speed = fish.baseSpeed * 3.4;
            break;
          }
        }

        if (fish.scatterTimer > 0) {
          fish.scatterTimer--;
          fish.speed += (fish.baseSpeed - fish.speed) * 0.05;
          fish.vx = Math.cos(fish.angle) * fish.speed;
          fish.vy = Math.sin(fish.angle) * fish.speed;
        } else {
          // Schooling cohesion towards schoolCenter
          const dx = schoolCenter.x - fish.x;
          const dy = schoolCenter.y - fish.y;
          const targetAngle = Math.atan2(dy, dx);
          fish.angle += (targetAngle - fish.angle) * 0.03;
          fish.vx = Math.cos(fish.angle) * fish.speed + Math.sin(time + i) * 0.25;
          fish.vy = Math.sin(fish.angle) * fish.speed * 0.4 + Math.cos(time + i) * 0.2;
        }

        fish.x += fish.vx;
        fish.y += fish.vy;
        fish.tailPhase += fish.tailFreq * (fish.speed / fish.baseSpeed);

        // Wrap around boundaries
        if (fish.x > width + 120) fish.x = -80;
        if (fish.x < -120) fish.x = width + 80;

        // Dynamic Submarine Spotlight Illumination on Lanternfish
        const fishIllum = getSearchlightIllumination(fish.x, fish.y);

        // Render sleek lanternfish
        ctx.save();
        ctx.translate(fish.x, fish.y);
        ctx.scale(fish.depth, fish.depth);
        ctx.rotate(Math.atan2(fish.vy, fish.vx));

        // Tail oscillation wave
        const tailWag = Math.sin(fish.tailPhase) * 4.5;

        // Slender Fusiform Fish Body
        ctx.beginPath();
        ctx.moveTo(fish.size, 0); // Snout
        ctx.quadraticCurveTo(fish.size * 0.3, -fish.size * 0.28, -fish.size * 0.6, -fish.size * 0.14);
        ctx.quadraticCurveTo(-fish.size, tailWag, -fish.size * 1.3, tailWag * 1.4); // Caudal peduncle
        ctx.quadraticCurveTo(-fish.size, tailWag, -fish.size * 0.6, fish.size * 0.14);
        ctx.quadraticCurveTo(fish.size * 0.3, fish.size * 0.28, fish.size, 0);
        ctx.closePath();

        const fishGrad = ctx.createLinearGradient(0, -fish.size * 0.3, 0, fish.size * 0.3);
        fishGrad.addColorStop(0, `rgba(${Math.floor(5 + fishIllum * 60)}, ${Math.floor(25 + fishIllum * 90)}, ${Math.floor(42 + fishIllum * 110)}, 0.9)`);
        fishGrad.addColorStop(0.5, `rgba(${Math.floor(10 + fishIllum * 80)}, ${Math.floor(48 + fishIllum * 110)}, ${Math.floor(72 + fishIllum * 130)}, 0.92)`);
        fishGrad.addColorStop(1, `rgba(0, ${Math.floor(180 + fishIllum * 60)}, ${Math.floor(220 + fishIllum * 35)}, ${0.85 + fishIllum * 0.15})`);
        ctx.fillStyle = fishGrad;
        ctx.fill();

        ctx.strokeStyle = `rgba(0, 245, 255, ${0.35 + activePulse * 0.3 + fishIllum * 0.4})`;
        ctx.lineWidth = 0.8 + fishIllum * 0.5;
        ctx.stroke();

        // Forked Caudal Fin (Tail)
        ctx.beginPath();
        ctx.moveTo(-fish.size * 1.25, tailWag * 1.3);
        ctx.lineTo(-fish.size * 1.65, tailWag * 1.6 - 6);
        ctx.lineTo(-fish.size * 1.45, tailWag * 1.3);
        ctx.lineTo(-fish.size * 1.65, tailWag * 1.6 + 6);
        ctx.closePath();
        ctx.fillStyle = `rgba(0, 245, 255, ${0.45 + activePulse * 0.35 + fishIllum * 0.3})`;
        ctx.fill();

        // Pectoral Fin Flutter
        ctx.beginPath();
        ctx.ellipse(
          fish.size * 0.2,
          fish.size * 0.12,
          fish.size * 0.28,
          fish.size * 0.1,
          Math.sin(fish.tailPhase * 1.2) * 0.3,
          0,
          Math.PI * 2
        );
        ctx.fillStyle = `rgba(0, 245, 255, ${0.35 + fishIllum * 0.35})`;
        ctx.fill();

        // Bioluminescent Photophores along the ventral belly
        const photophoreCount = 5;
        for (let p = 0; p < photophoreCount; p++) {
          const px = -fish.size * 0.4 + p * (fish.size * 0.22);
          const py = fish.size * 0.14 + (p === 2 ? 1 : 0);
          ctx.beginPath();
          ctx.arc(px, py, 1.3 + fishIllum * 0.4, 0, Math.PI * 2);
          ctx.fillStyle = '#00F5FF';
          ctx.shadowColor = '#00F5FF';
          ctx.shadowBlur = 6 + activePulse * 8 + fishIllum * 6;
          ctx.fill();
        }

        // Glowing Reflective Eye
        ctx.beginPath();
        ctx.arc(fish.size * 0.65, -fish.size * 0.08, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = fishIllum > 0.2 ? '#E0FFFF' : '#FFFFFF';
        ctx.shadowColor = '#00FFCC';
        ctx.shadowBlur = 5 + fishIllum * 6;
        ctx.fill();

        ctx.restore();
      }

      // ---------------------------------------------------------------------
      // LAYER 6: Pulsing Deep-Sea Medusa Jellies with Organic Trailing Tentacles
      // ---------------------------------------------------------------------
      for (const jelly of jellyfishList) {
        jelly.phase += jelly.propulsionSpeed;
        const contraction = Math.sin(jelly.phase);

        // Upward propulsion thrust during bell contraction
        if (contraction > 0.4) {
          jelly.vy -= 0.035 * jelly.depth;
        } else {
          jelly.vy += 0.015; // Slow sink glide
        }
        jelly.vy = Math.max(-1.4, Math.min(0.6, jelly.vy));
        jelly.y += jelly.vy;
        jelly.x += jelly.vx + Math.sin(time * 0.8 + jelly.phase) * 0.3;

        // Loop vertically
        if (jelly.y < -jelly.size * 2) {
          jelly.y = height + jelly.size;
          jelly.x = Math.random() * width;
        }

        const bellWidth = jelly.size * (1 - contraction * 0.22);
        const bellHeight = jelly.size * (1.1 + contraction * 0.28);
        const jellyIllum = getSearchlightIllumination(jelly.x, jelly.y);
        const jellyPulseIntensity =
          Math.max(0, contraction) * 0.5 + activePulse * 0.8 + jellyIllum * 0.6;

        ctx.save();
        ctx.translate(jelly.x, jelly.y);
        ctx.scale(jelly.depth, jelly.depth);

        // Translucent Umbrella Bell
        ctx.beginPath();
        ctx.moveTo(-bellWidth, 0);
        ctx.bezierCurveTo(-bellWidth, -bellHeight * 1.25, bellWidth, -bellHeight * 1.25, bellWidth, 0);
        ctx.quadraticCurveTo(0, -bellHeight * 0.2, -bellWidth, 0);
        ctx.closePath();

        const bellGrad = ctx.createRadialGradient(0, -bellHeight * 0.4, 4, 0, 0, bellWidth);
        bellGrad.addColorStop(
          0,
          `hsla(${jelly.glowHue}, 100%, 75%, ${0.28 + jellyPulseIntensity * 0.4})`
        );
        bellGrad.addColorStop(
          0.7,
          `hsla(${jelly.glowHue}, 90%, 55%, ${0.12 + jellyPulseIntensity * 0.25})`
        );
        bellGrad.addColorStop(1, 'rgba(0, 0, 0, 0.02)');
        ctx.fillStyle = bellGrad;
        ctx.shadowColor = `hsl(${jelly.glowHue}, 100%, 70%)`;
        ctx.shadowBlur = 12 + jellyPulseIntensity * 16;
        ctx.fill();

        ctx.strokeStyle = `hsla(${jelly.glowHue}, 100%, 80%, ${0.5 + jellyPulseIntensity * 0.5})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Glowing Radial Canal Meridians inside the bell
        for (let m = -3; m <= 3; m++) {
          ctx.beginPath();
          ctx.moveTo(0, -bellHeight * 0.8);
          ctx.quadraticCurveTo(
            (m * bellWidth) / 3.2,
            -bellHeight * 0.3,
            (m * bellWidth) / 3.6,
            -2
          );
          ctx.strokeStyle = `hsla(${jelly.glowHue}, 100%, 75%, ${0.35 + jellyPulseIntensity * 0.4})`;
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }

        // Inner Clover Stomach Gonad Organs
        for (let g = 0; g < 4; g++) {
          const gAngle = (g * Math.PI) / 2 + time * 0.5;
          const gx = Math.cos(gAngle) * (bellWidth * 0.28);
          const gy = -bellHeight * 0.4 + Math.sin(gAngle) * (bellHeight * 0.16);
          ctx.beginPath();
          ctx.arc(gx, gy, bellWidth * 0.12, 0, Math.PI * 2);
          ctx.fillStyle = `hsla(${jelly.glowHue + 20}, 100%, 70%, ${0.45 + jellyPulseIntensity * 0.45})`;
          ctx.shadowBlur = 10;
          ctx.fill();
        }

        // Trailing Undulating Tentacles with Dynamic Verlet / Fluid Drag Physics
        const tentacleSpacing = (bellWidth * 1.6) / (jelly.tentacles.length - 1 || 1);
        for (let t = 0; t < jelly.tentacles.length; t++) {
          const rootX = -bellWidth * 0.8 + t * tentacleSpacing;
          const rootY = 0;
          const pts = jelly.tentacles[t];

          ctx.beginPath();
          ctx.moveTo(rootX, rootY);

          for (let p = 0; p < pts.length; p++) {
            const joint = pts[p];
            const prevX = p === 0 ? rootX : pts[p - 1].x;
            const prevY = p === 0 ? rootY : pts[p - 1].y;

            // Rest position with downward fluid drag & sinusoidal ocean sway
            const segDist = bellHeight * 0.38;
            const sway = Math.sin(time * 2.2 + t * 0.7 + p * 0.45) * (p * 2.2 + 2);
            const targetX = prevX + sway * 0.35;
            const targetY = prevY + segDist;

            joint.vx = (joint.vx + (targetX - joint.x) * 0.22 - jelly.vx * 0.2) * 0.76;
            joint.vy = (joint.vy + (targetY - joint.y) * 0.22 - jelly.vy * 0.3) * 0.76;
            joint.x += joint.vx;
            joint.y += joint.vy;

            ctx.lineTo(joint.x, joint.y);
          }

          ctx.strokeStyle = `hsla(${jelly.glowHue}, 100%, 80%, ${0.35 + jellyPulseIntensity * 0.35})`;
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }

        ctx.restore();
      }

      // ---------------------------------------------------------------------
      // LAYER 7: Deep-Sea Anglerfish (Melanocetus with physics-swaying esca)
      // ---------------------------------------------------------------------
      // Anglerfish swimming motion & bounds
      anglerfish.x += anglerfish.vx;
      anglerfish.y += (anglerfish.targetY - anglerfish.y) * 0.015;
      anglerfish.tailPhase += 0.09;
      anglerfish.finPhase += 0.14;

      // Turn around if reaching screen margins
      if (anglerfish.x > width + 140 && anglerfish.facing === 1) {
        anglerfish.facing = -1;
        anglerfish.targetY = height * 0.35 + Math.random() * (height * 0.45);
      } else if (anglerfish.x < -140 && anglerfish.facing === -1) {
        anglerfish.facing = 1;
        anglerfish.targetY = height * 0.35 + Math.random() * (height * 0.45);
      }
      anglerfish.vx = anglerfish.facing * (1.1 + activePulse * 0.8);
      anglerfish.currentFacing += (anglerfish.facing - anglerfish.currentFacing) * 0.08;

      // Esca glow flare on active lyric pulse and searchlight sweep
      const anglerIllum = getSearchlightIllumination(anglerfish.x, anglerfish.y);
      anglerfish.escaGlow = 1.0 + activePulse * 1.8 + anglerIllum * 0.6;
      anglerfish.mouthOpen = 0.12 + activePulse * 0.28;

      ctx.save();
      ctx.translate(anglerfish.x, anglerfish.y);
      ctx.scale(anglerfish.currentFacing * anglerfish.scale, anglerfish.scale);

      const tailAngle = Math.sin(anglerfish.tailPhase) * 0.32;
      const finAngle = Math.sin(anglerfish.finPhase) * 0.28;
      const jawDrop = anglerfish.mouthOpen * 20;

      // Menacing Globular Body Silhouette
      ctx.beginPath();
      ctx.moveTo(35, -5); // Upper snout
      ctx.quadraticCurveTo(20, -32, -30, -26); // Dorsal hump
      ctx.quadraticCurveTo(-65, -18, -80, 0); // Caudal peduncle
      ctx.quadraticCurveTo(-60, 28, -25, 32); // Ventral belly
      ctx.quadraticCurveTo(25, 30 + jawDrop * 0.4, 42, 12 + jawDrop); // Lower jaw edge
      ctx.quadraticCurveTo(20, 2 + jawDrop * 0.5, 35, -5);
      ctx.closePath();

      const anglerGrad = ctx.createRadialGradient(0, 0, 10, -10, 0, 75);
      anglerGrad.addColorStop(
        0,
        `rgba(${Math.floor(8 + anglerIllum * 50)}, ${Math.floor(28 + anglerIllum * 60)}, ${Math.floor(45 + anglerIllum * 75)}, 0.96)`
      );
      anglerGrad.addColorStop(0.6, 'rgba(4, 15, 25, 0.98)');
      anglerGrad.addColorStop(1, 'rgba(1, 4, 10, 1.0)');
      ctx.fillStyle = anglerGrad;
      ctx.fill();

      ctx.strokeStyle = `rgba(0, 245, 255, ${0.28 + anglerIllum * 0.5})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Sharp Needle Teeth protruding from the gaping jaw (Glints under searchlight)
      ctx.strokeStyle = anglerIllum > 0.15 ? '#FFFFFF' : 'rgba(230, 250, 255, 0.9)';
      ctx.lineWidth = 1.4 + anglerIllum * 0.6;
      const upperTeeth = [
        [32, -6, 28, 4],
        [26, -9, 23, 6],
        [20, -11, 18, 5],
        [14, -12, 13, 2],
      ];
      for (const [x1, y1, x2, y2] of upperTeeth) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      const lowerTeeth = [
        [38, 10 + jawDrop, 32, -2 + jawDrop * 0.3],
        [32, 14 + jawDrop, 27, 1 + jawDrop * 0.3],
        [24, 18 + jawDrop, 20, 5 + jawDrop * 0.3],
        [16, 20 + jawDrop, 14, 8 + jawDrop * 0.3],
      ];
      for (const [x1, y1, x2, y2] of lowerTeeth) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Small Milky Abyssal Eye (Reflects flashlight beam)
      ctx.beginPath();
      ctx.arc(16, -16, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = anglerIllum > 0.2 ? '#E0FFFF' : '#FFFFFF';
      ctx.shadowColor = '#00F5FF';
      ctx.shadowBlur = 6 + anglerIllum * 10;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(16.5, -16, 1.6, 0, Math.PI * 2);
      ctx.fillStyle = '#020712';
      ctx.fill();

      // Fluttering Pectoral Fin
      ctx.save();
      ctx.translate(-15, 8);
      ctx.rotate(finAngle);
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 7, 0.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 245, 255, 0.3)';
      ctx.strokeStyle = 'rgba(0, 255, 200, 0.5)';
      ctx.lineWidth = 1.0;
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Flexible Oscillating Caudal Tail Fin
      ctx.save();
      ctx.translate(-80, 0);
      ctx.rotate(tailAngle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-32, -24);
      ctx.quadraticCurveTo(-22, 0, -32, 24);
      ctx.closePath();
      ctx.fillStyle = 'rgba(0, 245, 255, 0.38)';
      ctx.strokeStyle = 'rgba(0, 255, 200, 0.6)';
      ctx.lineWidth = 1.2;
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // ---------------------------------------------------------------------
      // Multi-Segment Spring-Damped Illicium Stalk & Esca Physics Simulation
      // ---------------------------------------------------------------------
      const stalkBaseX = 26;
      const stalkBaseY = -18;
      const node1 = anglerfish.stalkNodes[1];
      const node2 = anglerfish.stalkNodes[2];

      // Target rest positions in local fish coordinates with drag lag
      const dragLag = -anglerfish.vx * 12;
      const targetMidX = 14 + dragLag * 0.45;
      const targetMidY = -48 + Math.sin(time * 2.5) * 3;
      const targetTipX = 42 + dragLag * 0.85;
      const targetTipY = -34 + Math.sin(time * 3.2) * 6 + activePulse * 8;

      // Spring-mass-damper updates
      const springK = 0.16;
      const springDamp = 0.82;

      node1.vx = (node1.vx + (targetMidX - node1.x) * springK) * springDamp;
      node1.vy = (node1.vy + (targetMidY - node1.y) * springK) * springDamp;
      node1.x += node1.vx;
      node1.y += node1.vy;

      node2.vx = (node2.vx + (targetTipX - node2.x) * springK) * springDamp;
      node2.vy = (node2.vy + (targetTipY - node2.y) * springK) * springDamp;
      node2.x += node2.vx;
      node2.y += node2.vy;

      // Draw flexible Illicium stalk rod arching over forehead
      ctx.beginPath();
      ctx.moveTo(stalkBaseX, stalkBaseY);
      ctx.quadraticCurveTo(node1.x, node1.y, node2.x, node2.y);
      ctx.strokeStyle = 'rgba(0, 255, 220, 0.7)';
      ctx.lineWidth = 2.0;
      ctx.stroke();

      // Glowing Bioluminescent Esca (Lantern Bulb) at Stalk Tip
      const escaX = node2.x;
      const escaY = node2.y;
      const escaGlowRadius = 38 * anglerfish.escaGlow;
      const escaGrad = ctx.createRadialGradient(escaX, escaY, 2, escaX, escaY, escaGlowRadius);
      escaGrad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
      escaGrad.addColorStop(0.25, `rgba(0, 245, 255, ${0.85 * anglerfish.escaGlow})`);
      escaGrad.addColorStop(0.65, `rgba(0, 255, 170, ${0.35 * anglerfish.escaGlow})`);
      escaGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = escaGrad;
      ctx.beginPath();
      ctx.arc(escaX, escaY, escaGlowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Esca Core Bulb
      ctx.beginPath();
      ctx.arc(escaX, escaY, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = '#00F5FF';
      ctx.shadowBlur = 18 * anglerfish.escaGlow;
      ctx.fill();

      // Esca Micro-Filaments
      for (let f = 0; f < 3; f++) {
        ctx.beginPath();
        ctx.moveTo(escaX, escaY);
        ctx.lineTo(
          escaX + Math.sin(time * 3 + f) * 8 + 6,
          escaY + Math.cos(time * 3 + f) * 8 + 8
        );
        ctx.strokeStyle = 'rgba(0, 255, 220, 0.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.restore();

      // ---------------------------------------------------------------------
      // LAYER 8: Marine Snow Particulate & Deep Ocean Current Drift
      // ---------------------------------------------------------------------
      for (const p of snowParticles) {
        p.y += p.speedY;
        p.x += Math.sin(time * p.swayFreq * 10 + p.phase) * (p.swayAmp * 0.25);

        if (p.y > height + 10) {
          p.y = -10;
          p.x = Math.random() * width;
        }

        // Test if particle is illuminated by submarine spotlight
        const snowIllum = getSearchlightIllumination(p.x, p.y);
        const inLightBeam = snowIllum > 0.08;
        const currentOpacity = inLightBeam ? Math.min(1.0, p.opacity * 2.4 + snowIllum * 0.4) : p.opacity;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (inLightBeam ? 1.4 : 1.0), 0, Math.PI * 2);

        if (p.glow || inLightBeam) {
          ctx.fillStyle = `rgba(0, 245, 255, ${currentOpacity * 0.9})`;
          ctx.shadowColor = '#00F5FF';
          ctx.shadowBlur = inLightBeam ? 12 : 7;
        } else {
          ctx.fillStyle = `rgba(190, 235, 255, ${currentOpacity * 0.45})`;
          ctx.shadowBlur = 0;
        }
        ctx.fill();
      }

      // ---------------------------------------------------------------------
      // LAYER 9: Rising Wobbling Bubbles (with Interactive Pop Physics)
      // ---------------------------------------------------------------------
      for (let b = 0; b < bubbles.length; b++) {
        const bubble = bubbles[b];

        if (bubble.isPopping) {
          bubble.popProgress += 0.12;
          if (bubble.popProgress >= 1.0) {
            // Reset bubble at bottom vent
            const ventX = ventXPositions[Math.floor(Math.random() * ventXPositions.length)];
            const newBaseX = ventX + (Math.random() - 0.5) * 50;
            bubble.baseX = newBaseX;
            bubble.x = newBaseX;
            bubble.y = height + 10;
            bubble.isPopping = false;
            bubble.popProgress = 0;
          } else {
            // Pop splinter burst
            ctx.beginPath();
            ctx.arc(bubble.x, bubble.y, bubble.r * (1 + bubble.popProgress * 1.5), 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(0, 245, 255, ${(1 - bubble.popProgress) * 0.75})`;
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }
          continue;
        }

        bubble.phase += bubble.wobbleSpeed;
        bubble.y -= bubble.speed;
        bubble.x = bubble.baseX + Math.sin(bubble.phase) * bubble.wobbleAmp * 12;

        // Pop near ocean surface
        if (bubble.y < height * 0.08) {
          bubble.isPopping = true;
          continue;
        }

        const bubbleIllum = getSearchlightIllumination(bubble.x, bubble.y);

        // Draw translucent bubble with specular crescent reflection
        ctx.save();
        ctx.beginPath();
        ctx.arc(bubble.x, bubble.y, bubble.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(0, 245, 255, ${0.08 + bubbleIllum * 0.15})`;
        ctx.strokeStyle = `rgba(0, 255, 220, ${0.55 + bubbleIllum * 0.35})`;
        ctx.lineWidth = 1.0 + bubbleIllum * 0.5;
        ctx.shadowColor = '#00F5FF';
        ctx.shadowBlur = 8 + bubbleIllum * 8;
        ctx.fill();
        ctx.stroke();

        // Specular highlight arc
        ctx.beginPath();
        ctx.arc(
          bubble.x - bubble.r * 0.35,
          bubble.y - bubble.r * 0.35,
          bubble.r * 0.28,
          0,
          Math.PI * 2
        );
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowBlur = 4 + bubbleIllum * 4;
        ctx.fill();
        ctx.restore();
      }

      // ---------------------------------------------------------------------
      // LAYER 10: Submarine Submersible Spotlight / Flashlight Beam
      // ---------------------------------------------------------------------
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(searchlight.originX, searchlight.originY);
      ctx.arc(
        searchlight.originX,
        searchlight.originY,
        maxBeamLength,
        beamAngle - searchlight.spread,
        beamAngle + searchlight.spread
      );
      ctx.closePath();

      const beamGrad = ctx.createRadialGradient(
        searchlight.originX,
        searchlight.originY,
        20,
        searchlight.originX,
        searchlight.originY,
        maxBeamLength
      );
      beamGrad.addColorStop(0, 'rgba(180, 245, 255, 0.42)');
      beamGrad.addColorStop(0.2, 'rgba(0, 220, 255, 0.18)');
      beamGrad.addColorStop(0.55, 'rgba(0, 180, 240, 0.07)');
      beamGrad.addColorStop(1, 'rgba(0, 100, 200, 0.0)');
      ctx.fillStyle = beamGrad;
      ctx.fill();

      // Caustic Volumetric Light Shafts inside the beam
      for (let s = -2; s <= 2; s++) {
        const shaftAngle = beamAngle + s * (searchlight.spread * 0.35) + Math.sin(time + s) * 0.03;
        ctx.beginPath();
        ctx.moveTo(searchlight.originX, searchlight.originY);
        ctx.lineTo(
          searchlight.originX + Math.cos(shaftAngle) * maxBeamLength,
          searchlight.originY + Math.sin(shaftAngle) * maxBeamLength
        );
        ctx.strokeStyle = 'rgba(200, 250, 255, 0.07)';
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }

      // Focal Inspection Spotlight Pool centered at cursor / target
      const focalSpotGrad = ctx.createRadialGradient(
        searchlight.x,
        searchlight.y,
        10,
        searchlight.x,
        searchlight.y,
        240
      );
      focalSpotGrad.addColorStop(0, 'rgba(0, 245, 255, 0.22)');
      focalSpotGrad.addColorStop(0.4, 'rgba(0, 210, 240, 0.09)');
      focalSpotGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = focalSpotGrad;
      ctx.beginPath();
      ctx.arc(searchlight.x, searchlight.y, 240, 0, Math.PI * 2);
      ctx.fill();

      // Submersible Prow Light Emitter Lens
      ctx.beginPath();
      ctx.arc(searchlight.originX, searchlight.originY, 22, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(220, 250, 255, 0.88)';
      ctx.shadowColor = '#00F5FF';
      ctx.shadowBlur = 24;
      ctx.fill();
      ctx.restore();

      // ---------------------------------------------------------------------
      // LAYER 11: Bioluminescent Sonic Shockwaves & Sonar Pings
      // ---------------------------------------------------------------------
      for (let s = shockwavesRef.current.length - 1; s >= 0; s--) {
        const sw = shockwavesRef.current[s];
        sw.radius += 5.2;
        sw.alpha *= 0.958;

        if (sw.alpha < 0.02 || sw.radius > sw.maxRadius) {
          shockwavesRef.current.splice(s, 1);
          continue;
        }

        ctx.save();
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(0, 245, 255, ${sw.alpha * 0.85})`;
        ctx.lineWidth = 2.4;
        ctx.shadowColor = '#00F5FF';
        ctx.shadowBlur = 18;
        ctx.stroke();

        // Secondary concentric echo ring
        if (sw.radius > 25) {
          ctx.beginPath();
          ctx.arc(sw.x, sw.y, sw.radius - 20, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(0, 255, 180, ${sw.alpha * 0.45})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
        ctx.restore();
      }

      // ---------------------------------------------------------------------
      // LAYER 12: Cursor Mechanoluminescent Micro-plankton Wake
      // ---------------------------------------------------------------------
      for (let w = wakeParticlesRef.current.length - 1; w >= 0; w--) {
        const wp = wakeParticlesRef.current[w];
        wp.x += wp.vx;
        wp.y += wp.vy;
        wp.alpha *= 0.95;

        if (wp.alpha < 0.02) {
          wakeParticlesRef.current.splice(w, 1);
          continue;
        }

        ctx.beginPath();
        ctx.arc(wp.x, wp.y, wp.size, 0, Math.PI * 2);
        ctx.fillStyle = wp.color.replace('ALPHA', wp.alpha.toFixed(2));
        ctx.shadowColor = '#00F5FF';
        ctx.shadowBlur = 8;
        ctx.fill();
      }

      ctx.restore();
      animationId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      className={`fixed inset-0 w-screen h-screen overflow-hidden bg-[#01040A] text-white flex flex-col items-center justify-center select-none pt-24 sm:pt-28 pb-28 sm:pb-32 px-6 ${className}`}
    >
      {/* SVG Caustic Ripple Filter with Dynamic Living Water Turbulence */}
      <svg className="absolute w-0 h-0" aria-hidden="true">
        <filter id="abyssal-caustic-displacement">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.015 0.03"
            numOctaves="3"
            result="noise"
          >
            <animate
              attributeName="baseFrequency"
              dur="18s"
              values="0.012 0.025;0.018 0.036;0.012 0.025"
              repeatCount="indefinite"
            />
          </feTurbulence>
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="4.5"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>

      {/* Atmospheric Depth Imagery Layers & High-Fidelity Deep-Sea Creature Silhouette */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
        {/* Layer 1: High-res Pelagic Bioluminescent Siphonophore Depth */}
        <img
          src="https://images.unsplash.com/photo-1544551763-46a013bb70d5?auto=format&fit=crop&w=1920&q=80"
          alt=""
          crossOrigin="anonymous"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className="w-full h-full object-cover scale-105 blur-[2px] opacity-25 mix-blend-screen transition-opacity duration-1000"
        />
        {/* Layer 2: Deep Sea Caustic Water Rays */}
        <img
          src="https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=1920&q=80"
          alt=""
          crossOrigin="anonymous"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className="absolute inset-0 w-full h-full object-cover blur-[3px] opacity-15 mix-blend-color-dodge transition-opacity duration-1000 pointer-events-none"
        />
        {/* Layer 3: Hadal Micro-plankton Deep Abyss Field */}
        <img
          src="https://images.unsplash.com/photo-1551244072-5d12893278ab?auto=format&fit=crop&w=1920&q=80"
          alt=""
          crossOrigin="anonymous"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-screen pointer-events-none"
        />

        {/* Layer 4: High-Fidelity SVG Abyssal Deep-Sea Siphonophore / Dragonfish Silhouette */}
        <div className="absolute inset-0 opacity-40 mix-blend-screen overflow-hidden">
          <svg
            className="w-full h-full"
            viewBox="0 0 1920 1080"
            fill="none"
            preserveAspectRatio="xMidYMid slice"
          >
            <defs>
              <linearGradient id="abyssalViperGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#00F5FF" stopOpacity="0.4" />
                <stop offset="50%" stopColor="#00A896" stopOpacity="0.2" />
                <stop offset="100%" stopColor="#028090" stopOpacity="0.05" />
              </linearGradient>
              <filter id="escaGlowFilter">
                <feGaussianBlur stdDeviation="6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            {/* Distant Pelagic Siphonophore Silhouette */}
            <g opacity="0.6">
              <path
                d="M 1600 -40 Q 1550 200 1620 450 T 1580 800 T 1630 1120"
                stroke="url(#abyssalViperGrad)"
                strokeWidth="1.8"
                strokeDasharray="4 8"
              />
              <circle cx="1600" cy="180" r="6" fill="#00F5FF" filter="url(#escaGlowFilter)" />
              <circle cx="1620" cy="450" r="8" fill="#00FFCC" filter="url(#escaGlowFilter)" />
              <circle cx="1580" cy="720" r="5" fill="#00F5FF" filter="url(#escaGlowFilter)" />
            </g>
          </svg>
        </div>
      </div>

      {/* Interactive Bioluminescent Pelagic Simulation Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none z-0" />

      {/* Bespoke Cover Transition Dynamic Fluid Droplet / Singularity */}
      <AnimatePresence mode="wait">
        {Boolean(activeTrack?.albumArt) && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
            {phase === 'enter' && (
              <motion.div
                initial={{ scale: 0, opacity: 0.9 }}
                animate={{ scale: [0, 3.8], opacity: [0.8, 0] }}
                transition={{ duration: 1.4, ease: [0.1, 0.8, 0.2, 1] }}
                className="absolute w-56 h-56 rounded-full border border-cyan-400/50 shadow-[0_0_90px_rgba(0,245,255,0.6)] pointer-events-none"
              />
            )}

            <motion.div
              key={activeTrack.albumArt}
              initial={{ scale: 0.15, opacity: 0, scaleY: 2.2, y: 80 }}
              animate={{ scale: 1, opacity: 0.28, scaleY: 1.0, y: 0 }}
              exit={{
                scale: 0.05,
                opacity: 0,
                scaleY: 2.2,
                y: 80,
                transition: { duration: 0.6, ease: [0.4, 0, 1, 1] },
              }}
              transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-80 h-80 sm:w-96 sm:h-96 rounded-full overflow-hidden blur-[35px] border border-cyan-500/20"
            >
              <img
                src={activeTrack.albumArt}
                alt=""
                crossOrigin="anonymous"
                className="w-full h-full object-cover"
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mariana Hadal Trench Telemetry HUD Headers with Interactive Sonar Ping */}
      <div className="absolute top-16 left-6 right-6 flex items-center justify-between text-[10px] font-mono tracking-[0.25em] text-cyan-300/60 uppercase pointer-events-auto z-10 border-b border-cyan-500/10 pb-2">
        <button
          onClick={triggerSonarPing}
          className="flex items-center gap-2 group cursor-pointer hover:text-cyan-200 transition-colors"
          title="Click to emit active bathymetric sonar ping"
        >
          <span className="w-2 h-2 rounded-full bg-cyan-400 group-hover:scale-125 animate-pulse shadow-[0_0_8px_#00F5FF] transition-transform" />
          <span>HADAL ZONE // MARIANA TRENCH</span>
          <span className="text-cyan-400/90 font-bold">• 10,928M DEPTH</span>
          <span className="hidden md:inline px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/20 text-[8px] text-cyan-300">
            PING SONAR
          </span>
        </button>
        <div className="hidden sm:flex items-center gap-4 text-cyan-200/50 pointer-events-none">
          <span>PRESSURE: {hydroPressure} BAR</span>
          <span>SALINITY: 34.8 PSU</span>
          <span>TEMP: 1.4°C</span>
        </div>
      </div>

      {/* Main Kinetic Pelagic Lyrics Container */}
      <div className="relative z-10 w-full max-w-4xl flex flex-col items-center justify-center text-center gap-6 sm:gap-8 px-4">
        {visibleLyrics.map((item, idx) => {
          const isCurrent = idx === localActiveIndex;
          const dist = Math.abs(idx - localActiveIndex);

          if (isCurrent) {
            return (
              <motion.div
                key={`${item.timeMs}-${idx}`}
                layout
                initial={{ opacity: 0, y: 18, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -18, scale: 0.95 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                onClick={() => onLineClick?.(item.timeMs)}
                className="group relative cursor-pointer py-2 px-4 rounded-2xl transition-all duration-300"
              >
                {/* Bioluminescent Halo Backdrop on Active Sung Line */}
                <div
                  className="absolute inset-0 rounded-2xl bg-gradient-to-r from-cyan-500/10 via-emerald-500/15 to-cyan-500/10 blur-xl opacity-90 -z-10 group-hover:opacity-100 transition-opacity"
                  aria-hidden="true"
                />

                {/* Hydrodynamic Fluid Distortion Filter applied to Active Text */}
                <div
                  style={{ filter: 'url(#abyssal-caustic-displacement)' }}
                  className="text-2xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-white drop-shadow-[0_0_24px_rgba(0,245,255,0.7)] drop-shadow-[0_0_48px_rgba(0,255,157,0.4)] leading-snug"
                >
                  {wordTimings.length > 0 ? (
                    <div className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
                      {wordTimings.map((w, wIdx) => {
                        const isWordSung = wIdx <= activeSyncState.activeWordIndex;
                        const isWordActive = wIdx === activeSyncState.activeWordIndex;

                        return (
                          <span
                            key={wIdx}
                            className={`transition-all duration-200 inline-block ${
                              isWordActive
                                ? 'text-[#00F5FF] scale-110 drop-shadow-[0_0_20px_#00F5FF]'
                                : isWordSung
                                  ? 'text-white drop-shadow-[0_0_12px_rgba(0,255,180,0.6)]'
                                  : 'text-white/60'
                            }`}
                          >
                            <MultilingualText text={w.text} />
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <MultilingualText text={item.text} />
                  )}
                </div>

                {/* Submerged Active Word Underline Wave */}
                <div className="w-24 sm:w-36 h-[2px] mx-auto mt-3 rounded-full bg-gradient-to-r from-transparent via-[#00F5FF] to-transparent shadow-[0_0_12px_#00F5FF]" />
              </motion.div>
            );
          }

          // Inactive / Surrounding Lines (Floating Weightlessly in Deep Ocean)
          const opacity = dist === 1 ? 0.45 : dist === 2 ? 0.25 : 0.12;
          const scale = dist === 1 ? 0.94 : 0.88;

          return (
            <motion.div
              key={`${item.timeMs}-${idx}`}
              layout
              onClick={() => onLineClick?.(item.timeMs)}
              className={`cursor-pointer transition-all duration-300 select-none text-cyan-100/70 hover:text-cyan-200 hover:opacity-80 ${
                dist === 1
                  ? 'text-lg sm:text-2xl font-semibold'
                  : 'text-sm sm:text-lg font-medium'
              }`}
              style={{
                opacity,
                transform: `scale(${scale})`,
              }}
            >
              <MultilingualText text={item.text} />
            </motion.div>
          );
        })}
      </div>

      {/* Bottom Pelagic Abyss Status Footer */}
      <div className="absolute bottom-6 left-6 right-6 flex items-center justify-between text-[9px] font-mono tracking-[0.2em] text-cyan-400/40 uppercase pointer-events-none z-10 border-t border-cyan-500/10 pt-2">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
            <span>SIPHONOPHORE & ANGLERFISH DETECTED</span>
          </span>
          <span className="hidden sm:inline">•</span>
          <span className="hidden sm:inline">SUBMERSIBLE SEARCHLIGHT ACTIVE</span>
        </div>
        <div className="text-cyan-300/60 font-semibold">PRESS [T] TO CYCLE THEMES</div>
      </div>
    </div>
  );
}

export default AbyssalTrenchTheme;
