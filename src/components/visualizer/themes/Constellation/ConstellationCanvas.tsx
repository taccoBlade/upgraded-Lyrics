'use client';

import React, { useEffect, useRef } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { cleanLyricText } from '@/lib/lrclib';
import { getCanvasFontForWord } from '@/lib/typographyEngine';
import { LyricWord, findActiveWordIndex } from './wordTimingEngine';
import {
  StarNode,
  drawCelestialStar,
  buildConstellationEdges,
} from './constellationGeometry';
import { ConstellationPalette } from './paletteExtractor';
import {
  getConstellationForWordCountAndSeed,
  projectCelestialCoordinates,
  CelestialConstellation,
} from './celestialCatalog';

interface BackgroundStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  baseOpacity: number;
  twinkleSpeed: number;
  phase: number;
}

interface BackgroundMeteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  life: number;
  maxLife: number;
  opacity: number;
}

interface ExitingConstellation {
  nodes: StarNode[];
  words: LyricWord[];
  seed: number;
  constellation: CelestialConstellation;
  exitStartTime: number;
}

interface ConstellationCanvasProps {
  nodes?: StarNode[];
  words: LyricWord[];
  palette: ConstellationPalette;
  seed?: number;
  activeLineIndex?: number;
  prefersReducedMotion?: boolean;
  onWordClick?: (timeMs: number) => void;
}

export const ConstellationCanvas: React.FC<ConstellationCanvasProps> = ({
  nodes = [],
  words = [],
  palette,
  seed = 0,
  activeLineIndex = 0,
  prefersReducedMotion = false,
  onWordClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const nodesRef = useRef<StarNode[]>(nodes);
  const wordsRef = useRef<LyricWord[]>(words);
  const paletteRef = useRef<ConstellationPalette>(palette);
  const seedRef = useRef<number>(seed);
  const activeLineIndexRef = useRef<number>(activeLineIndex);
  const reducedMotionRef = useRef<boolean>(prefersReducedMotion);

  nodesRef.current = nodes;
  wordsRef.current = words;
  paletteRef.current = palette;
  seedRef.current = seed;
  activeLineIndexRef.current = activeLineIndex;
  reducedMotionRef.current = prefersReducedMotion;

  // Inter-constellation morphing / transition tracking with fast dissolution
  const exitingConstellationRef = useRef<ExitingConstellation | null>(null);
  const prevLineIndexRef = useRef<number>(activeLineIndex);
  const prevNodesRef = useRef<StarNode[]>(nodes);
  const prevWordsRef = useRef<LyricWord[]>(words);
  const enterStartTimeRef = useRef<number>(performance.now());

  // Detect line changes: fast hand-off between constellations
  useEffect(() => {
    if (activeLineIndex !== prevLineIndexRef.current) {
      if (prevNodesRef.current.length > 0) {
        const exitConstellation = getConstellationForWordCountAndSeed(
          prevWordsRef.current.length,
          prevLineIndexRef.current
        );
        exitingConstellationRef.current = {
          nodes: [...prevNodesRef.current],
          words: [...prevWordsRef.current],
          seed: prevLineIndexRef.current,
          constellation: exitConstellation,
          exitStartTime: performance.now(),
        };
      }
      prevLineIndexRef.current = activeLineIndex;
      prevNodesRef.current = nodes;
      prevWordsRef.current = words;
      enterStartTimeRef.current = performance.now();
    } else {
      prevNodesRef.current = nodes;
      prevWordsRef.current = words;
    }
  }, [activeLineIndex, nodes, words]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let animationFrameId: number;
    let isTabVisible = !document.hidden;

    // Ambient deep cosmos starfield with slow organic drift & gentle twinkling
    const starCount = typeof window !== 'undefined' && window.innerWidth < 768 ? 60 : 130;
    const stars: BackgroundStar[] = Array.from({ length: starCount }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.000035,
      vy: (Math.random() - 0.5) * 0.000035,
      size: 0.6 + Math.random() * 1.8,
      baseOpacity: 0.12 + Math.random() * 0.45,
      twinkleSpeed: 0.8 + Math.random() * 1.8,
      phase: Math.random() * Math.PI * 2,
    }));

    // Occasional delicate background meteors
    let activeMeteor: BackgroundMeteor | null = null;
    let nextMeteorTime = performance.now() + 3500 + Math.random() * 4500;
    let lastTime = performance.now();

    const handleVisibilityChange = () => {
      isTabVisible = !document.hidden;
      lastTime = performance.now();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const handleResize = () => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
    };

    handleResize();
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(canvas);

    // 60fps Authoritative Celestial Render Loop
    const render = (now: number) => {
      if (!isTabVisible) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      const dt = Math.min(0.08, (now - lastTime) * 0.001);
      lastTime = now;

      // Authoritative playback clock directly from player store
      const { currentTimeMs, syncOffsetMs } = usePlayerStore.getState();
      const effectiveTimeMs = currentTimeMs + syncOffsetMs;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const currentPalette = paletteRef.current;
      const currentWords = wordsRef.current;
      const currentNodes = nodesRef.current;
      const currentSeed = seedRef.current;
      const isReduced = reducedMotionRef.current;
      const isMobile = width < 640;

      // Select authentic real constellation for active word count
      const activeConstellation = getConstellationForWordCountAndSeed(
        currentWords.length,
        currentSeed
      );

      const baseDim = Math.min(width * 0.82, height * 0.62);
      const celestialScale = isMobile ? baseDim * 2.30 : baseDim * 2.95;
      const celestialDriftAngle = isReduced ? 0 : Math.sin(now * 0.001 * 0.02) * 0.015;

      // 1. Ambient Deep Space Twinkling Starfield
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (!isReduced) {
          s.x = (s.x + s.vx * dt * 1000 + 1) % 1;
          s.y = (s.y + s.vy * dt * 1000 + 1) % 1;
        }
        const px = s.x * width;
        const py = s.y * height;
        const twinkle = isReduced ? 1.0 : 0.6 + 0.4 * Math.sin(now * 0.0012 * s.twinkleSpeed + s.phase);
        ctx.fillStyle = currentPalette.starInactive;
        ctx.globalAlpha = s.baseOpacity * twinkle;
        ctx.beginPath();
        ctx.arc(px, py, s.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Background Meteors
      if (!isReduced) {
        if (!activeMeteor && now > nextMeteorTime) {
          const angle = Math.PI * 0.25 + (Math.random() - 0.5) * (Math.PI * 0.35);
          const speed = 360 + Math.random() * 240;
          activeMeteor = {
            x: Math.random() * width * 0.8,
            y: Math.random() * height * 0.28,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            length: 45 + Math.random() * 55,
            life: 0,
            maxLife: 0.65 + Math.random() * 0.45,
            opacity: 0.35,
          };
          nextMeteorTime = now + 4500 + Math.random() * 6500;
        }

        if (activeMeteor) {
          activeMeteor.life += dt;
          const p = activeMeteor.life / activeMeteor.maxLife;
          if (p >= 1.0) {
            activeMeteor = null;
          } else {
            activeMeteor.x += activeMeteor.vx * dt;
            activeMeteor.y += activeMeteor.vy * dt;

            const speed = Math.hypot(activeMeteor.vx, activeMeteor.vy) || 1;
            const dirX = activeMeteor.vx / speed;
            const dirY = activeMeteor.vy / speed;
            const tailX = activeMeteor.x - dirX * activeMeteor.length;
            const tailY = activeMeteor.y - dirY * activeMeteor.length;

            const alpha = Math.sin(Math.PI * p) * activeMeteor.opacity;
            const meteorGrad = ctx.createLinearGradient(activeMeteor.x, activeMeteor.y, tailX, tailY);
            meteorGrad.addColorStop(0, '#FFFFFF');
            meteorGrad.addColorStop(0.3, `${currentPalette.starActive}88`);
            meteorGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = meteorGrad;
            ctx.lineWidth = 1.3;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(activeMeteor.x, activeMeteor.y);
            ctx.lineTo(tailX, tailY);
            ctx.stroke();

            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(activeMeteor.x, activeMeteor.y, 1.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }

      // Authoritative Active Word Index directly from audio clock
      const activeIdx = findActiveWordIndex(currentWords, effectiveTimeMs);

      // Real-Life Constellation Accumulation & Dissolution Engine:
      // Authentic constellation lines illuminate progressively as the verse unfolds.
      // After the verse completes, the completed constellation smoothly dissolves out into the cosmos.
      let dissolveAlpha = 1.0;
      const lastWord = currentWords && currentWords.length > 0 ? currentWords[currentWords.length - 1] : null;
      if (lastWord && effectiveTimeMs > lastWord.endMs) {
        const elapsedAfterEnd = effectiveTimeMs - lastWord.endMs;
        if (elapsedAfterEnd > 200) {
          dissolveAlpha = Math.max(0.0, 1.0 - (elapsedAfterEnd - 200) / 220);
        }
      }

      const maxCompletedIdx = activeIdx >= 0 ? activeIdx : 0;

      // Constellation Entrance Timing & Node Metrics
      const enterElapsed = now - enterStartTimeRef.current;
      const enterProgress = Math.min(1.0, enterElapsed / 200);
      const enterAlpha = enterProgress;
      const nodeCount = currentNodes.length;

      // Project celestial coordinates for all stars in this authentic constellation
      const projectedStarsMap = new Map<string, { x: number; y: number }>();
      for (const s of activeConstellation.stars) {
        const pt = projectCelestialCoordinates(
          s.raHours,
          s.decDeg,
          activeConstellation.centerRa,
          activeConstellation.centerDec,
          celestialScale,
          width,
          height,
          celestialDriftAngle
        );
        projectedStarsMap.set(s.id, pt);
      }

      // Map star positions from currentNodes if available for exact alignment
      const starNodePosMap = new Map<string, { x: number; y: number }>();
      for (const n of currentNodes) {
        if (n.starId) starNodePosMap.set(n.starId, { x: n.x, y: n.y });
        if (n.starName) starNodePosMap.set(n.starName.toLowerCase(), { x: n.x, y: n.y });
        const parts = n.id.split('-');
        if (parts.length >= 3) {
          const starId = parts.slice(1, -1).join('-');
          starNodePosMap.set(starId, { x: n.x, y: n.y });
        }
      }

      // 2. Geometric Triangulated Word Plexus Wireframe (Only revealed as stars are unlocked for maximum WOW factor)
      const meshEdges = buildConstellationEdges(nodeCount);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.0;
      ctx.globalAlpha = 0.65 * enterAlpha * dissolveAlpha;

      for (const edge of meshEdges) {
        // Never reveal future wireframe edges before reaching their nodes
        if (activeIdx >= 0 && edge.fromIndex <= activeIdx && edge.toIndex <= activeIdx) {
          const n1 = currentNodes[edge.fromIndex];
          const n2 = currentNodes[edge.toIndex];
          if (n1 && n2) {
            ctx.beginPath();
            ctx.moveTo(n1.x, n1.y);
            ctx.lineTo(n2.x, n2.y);
            ctx.stroke();
          }
        }
      }
      ctx.restore();

      // 3. Render Exiting Constellation (FAST Crisp Dissolve ~200ms per user request)
      const exiting = exitingConstellationRef.current;
      if (exiting) {
        const elapsedExit = now - exiting.exitStartTime;
        const exitProgress = Math.min(1.0, elapsedExit / 200); // Crisp 200ms fade
        const exitAlpha = Math.max(0.0, 1.0 - exitProgress);

        if (exitAlpha > 0.01) {
          ctx.save();
          const driftExpand = exitProgress * 6;

          // Connect existing constellation lines (STRAIGHT)
          const exitingEdges = buildConstellationEdges(exiting.nodes.length);
          for (const edge of exitingEdges) {
            const n1 = exiting.nodes[edge.fromIndex];
            const n2 = exiting.nodes[edge.toIndex];
            if (n1 && n2) {
              ctx.strokeStyle = currentPalette.starActive;
              ctx.lineWidth = 1.8;
              ctx.globalAlpha = 0.35 * exitAlpha;
              ctx.beginPath();
              ctx.moveTo(n1.x, n1.y);
              ctx.lineTo(n2.x, n2.y);
              ctx.stroke();
            }
          }

          // Stars & faded words
          for (let i = 0; i < exiting.nodes.length; i++) {
            const en = exiting.nodes[i];
            const ew = exiting.words[i];
            const driftY = (i % 2 === 0 ? -1 : 1) * driftExpand * 0.3;

            drawCelestialStar(ctx, en.x, en.y + driftY, en.size * 1.3, currentPalette.starActive, false, 0.55 * exitAlpha, 0);

            if (ew && ew.text) {
              const ewText = cleanLyricText(ew.text);
              ctx.font = getCanvasFontForWord(ewText, 'constellation', isMobile ? 14 : 18, 500);
              ctx.fillStyle = '#FFFFFF';
              ctx.globalAlpha = 0.30 * exitAlpha;
              ctx.textAlign = 'center';
              ctx.fillText(ewText, en.x, en.y + driftY + 22);
            }
          }
          ctx.restore();
        } else {
          exitingConstellationRef.current = null;
        }
      }

      // 4. Draw STRAIGHT Illuminated Constellation Trails (Razor-Sharp Straight Laser Lines)
      if (nodeCount > 0 && activeIdx >= 0) {
        ctx.save();

        // 5a. Fully traversed segments (0 to activeIdx - 1) — STRAIGHT LINES
        for (let i = 0; i < Math.min(activeIdx, nodeCount - 1); i++) {
          const n1 = currentNodes[i];
          const n2 = currentNodes[i + 1];
          if (!n1 || !n2) continue;

          // Outer Starlight Halo Glow
          ctx.strokeStyle = currentPalette.starActive;
          ctx.lineWidth = isMobile ? 3.4 : 4.5;
          ctx.lineCap = 'round';
          ctx.globalAlpha = 0.85 * enterAlpha * dissolveAlpha;
          ctx.beginPath();
          ctx.moveTo(n1.x, n1.y);
          ctx.lineTo(n2.x, n2.y);
          ctx.stroke();

          // Intense Pure White Starlight Core
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.8;
          ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
          ctx.beginPath();
          ctx.moveTo(n1.x, n1.y);
          ctx.lineTo(n2.x, n2.y);
          ctx.stroke();
        }

        // 5b. Straight laser shooting forward towards next star in real time as vocal articulates
        if (activeIdx < nodeCount - 1) {
          const currWord = currentWords[activeIdx];
          const nextWord = currentWords[activeIdx + 1];
          const tStart = currWord.startMs;
          const tNext = nextWord ? nextWord.startMs : currWord.endMs;
          const wordSpan = Math.max(60, tNext - tStart);

          if (effectiveTimeMs >= tStart) {
            const rawP = Math.max(0, Math.min(1, (effectiveTimeMs - tStart) / wordSpan));
            const smoothP = rawP * rawP * (3 - 2 * rawP);
            const n1 = currentNodes[activeIdx];
            const n2 = currentNodes[activeIdx + 1];
            if (n1 && n2) {
              const px = n1.x + (n2.x - n1.x) * smoothP;
              const py = n1.y + (n2.y - n1.y) * smoothP;

              ctx.strokeStyle = currentPalette.starActive;
              ctx.lineWidth = isMobile ? 3.4 : 4.5;
              ctx.lineCap = 'round';
              ctx.globalAlpha = 0.88 * enterAlpha * dissolveAlpha;
              ctx.beginPath();
              ctx.moveTo(n1.x, n1.y);
              ctx.lineTo(px, py);
              ctx.stroke();

              ctx.strokeStyle = '#FFFFFF';
              ctx.lineWidth = 1.8;
              ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
              ctx.beginPath();
              ctx.moveTo(n1.x, n1.y);
              ctx.lineTo(px, py);
              ctx.stroke();

              // Leading bright needle spark head
              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath();
              ctx.arc(px, py, isMobile ? 3.0 : 4.0, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        ctx.restore();
      }

      // 6. Draw Stars & Lyrical Words at each Constellation Node (Progressive WOW-Factor Reveal)
      // Future stars and words are STRICTLY kept unrevealed until the vocal reaches them!
      const effectiveActiveIdx = activeIdx >= 0 ? activeIdx : (currentWords.length > 0 && effectiveTimeMs >= currentWords[0].startMs - 200) ? 0 : -1;
      const maxRenderIdx = effectiveActiveIdx >= 0 ? Math.min(effectiveActiveIdx, nodeCount - 1) : -1;

      for (let i = 0; i <= maxRenderIdx; i++) {
        const node = currentNodes[i];
        const word = currentWords[i];
        if (!node) continue;

        const isStarActive = i === effectiveActiveIdx;
        const isStarVisited = i < effectiveActiveIdx;

        ctx.save();

        if (isStarActive) {
          // A. Concentric Circular Ring Reticle centered on active star (matching video)
          const ringRadius = isMobile ? 16 : 21;
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
          ctx.lineWidth = 1.3;
          ctx.shadowColor = 'rgba(255, 255, 255, 0.7)';
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(node.x, node.y, ringRadius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          // B. Radiant 4-Pointed Needle Starburst (Prominent scale matching reference)
          const rayLen = isMobile ? 28 : 38;
          drawCelestialStar(
            ctx,
            node.x,
            node.y,
            rayLen,
            '#FFFFFF',
            false,
            1.4 * enterAlpha * dissolveAlpha,
            0
          );

          // C. Pure white central core disc
          ctx.fillStyle = '#FFFFFF';
          ctx.globalAlpha = 1.0;
          ctx.beginPath();
          ctx.arc(node.x, node.y, 4.0, 0, Math.PI * 2);
          ctx.fill();
        } else if (isStarVisited) {
          // Pure White 4-Pointed Starburst (Visited Word)
          const r = isMobile ? 14 : 18;
          drawCelestialStar(
            ctx,
            node.x,
            node.y,
            r,
            '#FFFFFF',
            false,
            1.1 * enterAlpha * dissolveAlpha,
            Math.PI * 0.25
          );

          ctx.fillStyle = '#FFFFFF';
          ctx.globalAlpha = 1.0;
          ctx.beginPath();
          ctx.arc(node.x, node.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }

        // 7. Celestial Lyrical Word Typography (Clean, high-impact typography matching video)
        if (word && word.text) {
          const cleanText = cleanLyricText(word.text);
          if (cleanText) {
            const isElevated = node.isElevated ?? (node.y < height * 0.45);

            if (isStarActive) {
              const fontSize = isMobile ? 34 : 48;
              ctx.font = getCanvasFontForWord(cleanText, 'constellation', fontSize, 700);
              ctx.textAlign = 'center';
              ctx.textBaseline = isElevated ? 'bottom' : 'top';
              const textOffsetY = isElevated ? -(isMobile ? 26 : 32) : (isMobile ? 26 : 32);

              ctx.shadowColor = 'rgba(255, 255, 255, 0.9)';
              ctx.shadowBlur = 24;
              ctx.fillStyle = '#FFFFFF';
              ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
              ctx.fillText(cleanText, node.x, node.y + textOffsetY);
            } else if (isStarVisited) {
              const fontSize = isMobile ? 13 : 15;
              ctx.font = getCanvasFontForWord(cleanText, 'constellation', fontSize, 600);
              ctx.textAlign = 'center';
              ctx.textBaseline = isElevated ? 'bottom' : 'top';
              const textOffsetY = isElevated ? -(isMobile ? 12 : 16) : (isMobile ? 12 : 16);

              ctx.shadowColor = 'rgba(255, 255, 255, 0.4)';
              ctx.shadowBlur = 8;
              ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
              ctx.globalAlpha = 0.88 * enterAlpha * dissolveAlpha;
              ctx.fillText(cleanText, node.x, node.y + textOffsetY);
            }
          }
        }

        ctx.restore();
      }

      ctx.restore();

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      resizeObserver.disconnect();
    };
  }, []);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !onWordClick) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    const currentNodes = nodesRef.current;
    const currentWords = wordsRef.current;
    if (!currentNodes || !currentWords) return;

    for (let i = 0; i < currentNodes.length; i++) {
      const node = currentNodes[i];
      const word = currentWords[i];
      if (!node || !word) continue;

      const distStar = Math.hypot(clickX - node.x, clickY - node.y);
      const distWord = Math.hypot(clickX - node.x, clickY - (node.y + 26));
      if (distStar < 50 || distWord < 45) {
        onWordClick(word.startMs);
        return;
      }
    }
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleCanvasClick}
      className="absolute inset-0 w-full h-full pointer-events-auto cursor-pointer select-none z-10"
      style={{ width: '100%', height: '100%' }}
    />
  );
};
