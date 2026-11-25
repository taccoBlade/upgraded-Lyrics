'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { cleanLyricText } from '@/lib/lrclib';
import { getCanvasFontForWord } from '@/lib/typographyEngine';
import { LyricWord, findActiveWordIndex } from './wordTimingEngine';
import {
  StarNode,
  drawCelestialStar,
  buildConstellationEdges,
  colorWithAlpha,
} from './constellationGeometry';
import { ConstellationPalette } from './paletteExtractor';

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
  edges: ReturnType<typeof buildConstellationEdges>;
  exitStartTime: number;
}

interface ConstellationCanvasProps {
  nodes?: StarNode[];
  words: LyricWord[];
  palette: ConstellationPalette;
  activeLineIndex?: number;
  prefersReducedMotion?: boolean;
  onWordClick?: (timeMs: number) => void;
}

export const ConstellationCanvas: React.FC<ConstellationCanvasProps> = ({
  nodes = [],
  words = [],
  palette,
  activeLineIndex = 0,
  prefersReducedMotion = false,
  onWordClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const nodesRef = useRef<StarNode[]>(nodes);
  const wordsRef = useRef<LyricWord[]>(words);
  const paletteRef = useRef<ConstellationPalette>(palette);
  const edges = useMemo(() => buildConstellationEdges(nodes), [nodes]);
  const edgesRef = useRef(edges);
  const reducedMotionRef = useRef<boolean>(prefersReducedMotion);

  nodesRef.current = nodes;
  wordsRef.current = words;
  paletteRef.current = palette;
  edgesRef.current = edges;
  reducedMotionRef.current = prefersReducedMotion;

  // Inter-constellation morphing / transition tracking with fast dissolution
  const exitingConstellationRef = useRef<ExitingConstellation | null>(null);
  const prevLineIndexRef = useRef<number>(activeLineIndex);
  const prevNodesRef = useRef<StarNode[]>(nodes);
  const prevWordsRef = useRef<LyricWord[]>(words);
  const enterStartTimeRef = useRef<number>(performance.now());

  // Detect line changes: hand-off between constellations
  useEffect(() => {
    if (activeLineIndex !== prevLineIndexRef.current) {
      if (prevNodesRef.current.length > 0) {
        exitingConstellationRef.current = {
          nodes: [...prevNodesRef.current],
          words: [...prevWordsRef.current],
          edges: buildConstellationEdges(prevNodesRef.current),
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
      const isReduced = reducedMotionRef.current;
      const isMobile = width < 640;
      const nodeCount = currentNodes.length;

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
            meteorGrad.addColorStop(0.3, colorWithAlpha(currentPalette.starActive, 0.53));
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

      // Real-Life Constellation Accumulation & Dissolution Engine
      let dissolveAlpha = 1.0;
      const lastWord = currentWords && currentWords.length > 0 ? currentWords[currentWords.length - 1] : null;
      if (lastWord && effectiveTimeMs > lastWord.endMs) {
        const elapsedAfterEnd = effectiveTimeMs - lastWord.endMs;
        if (elapsedAfterEnd > 250) {
          dissolveAlpha = Math.max(0.0, 1.0 - (elapsedAfterEnd - 250) / 250);
        }
      }
      const maxCompletedIdx = activeIdx >= 0 ? activeIdx : 0;

      // Entrance Progress (smooth 280ms fade)
      const enterElapsed = now - enterStartTimeRef.current;
      const enterAlpha = Math.min(1.0, enterElapsed / 280);

      // 2. Render Exiting Constellation (Smooth 300ms Dissolve)
      const exiting = exitingConstellationRef.current;
      if (exiting) {
        const elapsedExit = now - exiting.exitStartTime;
        const exitProgress = Math.min(1.0, elapsedExit / 300);
        const exitAlpha = Math.max(0.0, 1.0 - exitProgress);

        if (exitAlpha > 0.01) {
          ctx.save();
          // Connect existing constellation lines
          for (const edge of exiting.edges) {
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
            drawCelestialStar(ctx, en.x, en.y, en.size * 1.3, currentPalette.starActive, false, 0.55 * exitAlpha, 0);

            if (ew && ew.text) {
              const ewText = cleanLyricText(ew.text);
              ctx.font = getCanvasFontForWord(ewText, 'constellation', isMobile ? 14 : 18, 500);
              ctx.fillStyle = '#FFFFFF';
              ctx.globalAlpha = 0.30 * exitAlpha;
              ctx.textAlign = 'center';
              ctx.fillText(ewText, en.x, en.y + 22);
            }
          }
          ctx.restore();
        } else {
          exitingConstellationRef.current = null;
        }
      }

      // 3. Faint Celestial Constellation Blueprint Wireframe (Sacred Geometry)
      if (nodeCount > 1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 0.9;
        ctx.globalAlpha = 0.5 * enterAlpha * dissolveAlpha;
        ctx.setLineDash([3, 5]);
        ctx.beginPath();
        for (let i = 0; i < nodeCount - 1; i++) {
          const n1 = currentNodes[i];
          const n2 = currentNodes[i + 1];
          if (n1 && n2) {
            ctx.moveTo(n1.x, n1.y);
            ctx.lineTo(n2.x, n2.y);
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 4. Calculate Continuous Focal Travelling Star Position
      let focalStarX = currentNodes[0]?.x ?? 0;
      let focalStarY = currentNodes[0]?.y ?? 0;
      let travelProgress = 0;
      let isTravelling = false;

      if (nodeCount > 0) {
        if (activeIdx < 0) {
          // Resting at start node before vocal begins
          focalStarX = currentNodes[0].x;
          focalStarY = currentNodes[0].y;
        } else if (activeIdx >= nodeCount - 1) {
          // Resting at destination node after line ends
          focalStarX = currentNodes[nodeCount - 1].x;
          focalStarY = currentNodes[nodeCount - 1].y;
        } else {
          // Seamless Continuous Transit between activeIdx and activeIdx + 1
          const currWord = currentWords[activeIdx];
          const nextWord = currentWords[activeIdx + 1];
          const tStart = currWord.startMs;
          const tNext = nextWord ? nextWord.startMs : currWord.endMs;
          const span = Math.max(80, tNext - tStart);

          const rawT = Math.max(0, Math.min(1, (effectiveTimeMs - tStart) / span));
          // Cubic smoothstep easing: continuous derivative, no velocity discontinuities or jarring jumps
          const smoothT = rawT * rawT * (3 - 2 * rawT);
          travelProgress = smoothT;

          const n1 = currentNodes[activeIdx];
          const n2 = currentNodes[activeIdx + 1];
          focalStarX = n1.x + (n2.x - n1.x) * smoothT;
          focalStarY = n1.y + (n2.y - n1.y) * smoothT;
          isTravelling = rawT > 0.02 && rawT < 0.98;
        }
      }

      // 5. Draw Illuminated Continuous Constellation Laser Lines
      if (nodeCount > 0 && activeIdx >= 0) {
        ctx.save();

        // 5a. Fully Traversed Completed Segments (0 to activeIdx - 1)
        for (let i = 0; i < Math.min(activeIdx, nodeCount - 1); i++) {
          const n1 = currentNodes[i];
          const n2 = currentNodes[i + 1];
          if (!n1 || !n2) continue;

          // Outer Glow
          ctx.strokeStyle = currentPalette.starActive;
          ctx.lineWidth = isMobile ? 3.0 : 4.0;
          ctx.lineCap = 'round';
          ctx.globalAlpha = 0.85 * enterAlpha * dissolveAlpha;
          ctx.beginPath();
          ctx.moveTo(n1.x, n1.y);
          ctx.lineTo(n2.x, n2.y);
          ctx.stroke();

          // Intense Core
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.6;
          ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
          ctx.beginPath();
          ctx.moveTo(n1.x, n1.y);
          ctx.lineTo(n2.x, n2.y);
          ctx.stroke();
        }

        // 5b. Active Continuous Segment: from currentNodes[activeIdx] to focalStar (focalStarX, focalStarY)
        if (activeIdx < nodeCount - 1) {
          const n1 = currentNodes[activeIdx];
          if (n1) {
            // Outer Starlight Halo
            ctx.strokeStyle = currentPalette.starActive;
            ctx.lineWidth = isMobile ? 3.2 : 4.2;
            ctx.lineCap = 'round';
            ctx.globalAlpha = 0.9 * enterAlpha * dissolveAlpha;
            ctx.beginPath();
            ctx.moveTo(n1.x, n1.y);
            ctx.lineTo(focalStarX, focalStarY);
            ctx.stroke();

            // Pure White Laser Core
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.8;
            ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
            ctx.beginPath();
            ctx.moveTo(n1.x, n1.y);
            ctx.lineTo(focalStarX, focalStarY);
            ctx.stroke();
          }
        }

        ctx.restore();
      }

      // 6. Draw Stars & Words at Every Node with Birth "POP" on Word Articulation
      for (let i = 0; i < nodeCount; i++) {
        const node = currentNodes[i];
        const word = currentWords[i];
        if (!node) continue;

        const isVisited = activeIdx >= 0 && i < activeIdx;
        const isActive = i === activeIdx;
        const isFuture = activeIdx < 0 || i > activeIdx;

        const wordStart = word ? word.startMs : 0;
        const ageSinceOnset = effectiveTimeMs - wordStart;

        ctx.save();

        const wordEnd = word ? word.endMs : wordStart + 350;

        if (isActive) {
          // FLUID STAR POP & BLOOM: Smooth sinusoidal ease-in-out expansion
          const popDuration = 450;
          const popProgress = (ageSinceOnset >= 0 && ageSinceOnset < popDuration)
            ? ageSinceOnset / popDuration
            : 1.0;
          // Smooth bell curve expansion: 1.0 -> 1.42 -> 1.12 smoothly without sharp peaks
          const popExpansion = 0.42 * Math.sin(popProgress * Math.PI) * Math.exp(-popProgress * 1.6);
          const popScale = 1.0 + popExpansion;

          // Expanding Luminous Shockwave Ripple Ring on POP (smooth cubic decay)
          if (popProgress < 1.0) {
            const shockRadius = 6 + 28 * Math.sin(popProgress * Math.PI * 0.5);
            const shockAlpha = (1 - popProgress * popProgress) * 0.85 * enterAlpha * dissolveAlpha;
            ctx.save();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.5 * (1 - popProgress);
            ctx.shadowColor = currentPalette.starActive;
            ctx.shadowBlur = 10;
            ctx.globalAlpha = shockAlpha;
            ctx.beginPath();
            ctx.arc(node.x, node.y, shockRadius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();

            // Celestial stardust sparks drifting outward smoothly
            ctx.save();
            for (let s = 0; s < 6; s++) {
              const sAngle = (s / 6) * Math.PI * 2 + (node.x % 10);
              const sDist = 10 + 22 * popProgress;
              const sx = node.x + Math.cos(sAngle) * sDist;
              const sy = node.y + Math.sin(sAngle) * sDist;
              ctx.fillStyle = '#FFFFFF';
              ctx.globalAlpha = (1 - popProgress) * 0.8 * enterAlpha * dissolveAlpha;
              ctx.beginPath();
              ctx.arc(sx, sy, 1.2 * (1 - popProgress * 0.4), 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }

          // Active Star Radiant 8-Pointed Starburst (Smoothly breathing)
          const rayLen = (isMobile ? 24 : 34) * popScale;
          drawCelestialStar(
            ctx,
            node.x,
            node.y,
            rayLen,
            '#FFFFFF',
            true,
            1.35 * enterAlpha * dissolveAlpha,
            now * 0.0008
          );

          // Central white core disc
          ctx.fillStyle = '#FFFFFF';
          ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
          ctx.beginPath();
          ctx.arc(node.x, node.y, 3.8 * popScale, 0, Math.PI * 2);
          ctx.fill();
        } else if (isVisited) {
          // SMOOTH ORGANIC SETTLE: Star smoothly scales down and glides into its permanent crystal state over 380ms
          const settleDuration = 380;
          const timeSinceActive = Math.max(0, effectiveTimeMs - wordEnd);
          const settleProgress = Math.min(1.0, timeSinceActive / settleDuration);
          // Smooth cubic ease-out curve (zero frame jumping)
          const settleT = settleProgress * settleProgress * (3 - 2 * settleProgress);

          const activeRay = isMobile ? 24 : 34;
          const crystalRay = node.size * 2.2;
          const currentRayLen = activeRay + (crystalRay - activeRay) * settleT;

          const currentRotation = (now * 0.0008) * (1 - settleT) + (Math.PI * 0.25) * settleT;
          const currentBrightness = (1.35 - 0.3 * settleT) * enterAlpha * dissolveAlpha;
          const coreRadius = 3.8 - 1.0 * settleT;

          drawCelestialStar(
            ctx,
            node.x,
            node.y,
            currentRayLen,
            '#FFFFFF',
            true,
            currentBrightness,
            currentRotation
          );

          ctx.fillStyle = '#FFFFFF';
          ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
          ctx.beginPath();
          ctx.arc(node.x, node.y, coreRadius, 0, Math.PI * 2);
          ctx.fill();
        } else if (isFuture) {
          // Dormant Unvisited Star: Delicate faint node in the background (no jumping surprise)
          drawCelestialStar(
            ctx,
            node.x,
            node.y,
            10,
            currentPalette.starInactive,
            false,
            0.28 * enterAlpha * dissolveAlpha,
            0
          );

          ctx.fillStyle = '#FFFFFF';
          ctx.globalAlpha = 0.35 * enterAlpha * dissolveAlpha;
          ctx.beginPath();
          ctx.arc(node.x, node.y, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }

        // Lyrical Word Typography
        if (word && word.text) {
          const cleanText = cleanLyricText(word.text);
          if (cleanText) {
            const isElevated = node.isElevated ?? (node.y < height * 0.45);

            if (isActive) {
              const baseFontSize = isMobile ? 32 : 44;
              ctx.font = getCanvasFontForWord(cleanText, 'constellation', baseFontSize, 700);
              ctx.textAlign = 'center';
              ctx.textBaseline = isElevated ? 'bottom' : 'top';
              const textOffsetY = isElevated ? -(isMobile ? 24 : 30) : (isMobile ? 24 : 30);

              ctx.shadowColor = 'rgba(255, 255, 255, 0.95)';
              ctx.shadowBlur = 22;
              ctx.fillStyle = '#FFFFFF';
              ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
              const labelWidth = Math.min(ctx.measureText(cleanText).width, width * 0.88);
              const labelX = Math.max(labelWidth / 2 + 8, Math.min(width - labelWidth / 2 - 8, node.x));
              ctx.fillText(cleanText, labelX, node.y + textOffsetY, width * 0.88);
            } else if (isVisited) {
              const fontSize = isMobile ? 13 : 15;
              ctx.font = getCanvasFontForWord(cleanText, 'constellation', fontSize, 500);
              ctx.textAlign = 'center';
              ctx.textBaseline = isElevated ? 'bottom' : 'top';
              const textOffsetY = isElevated ? -(isMobile ? 12 : 16) : (isMobile ? 12 : 16);

              ctx.shadowColor = 'rgba(255, 255, 255, 0.4)';
              ctx.shadowBlur = 6;
              ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
              ctx.globalAlpha = 0.82 * enterAlpha * dissolveAlpha;
              ctx.fillText(cleanText, node.x, node.y + textOffsetY);
            } else if (isFuture) {
              const fontSize = isMobile ? 12 : 13;
              ctx.font = getCanvasFontForWord(cleanText, 'constellation', fontSize, 400);
              ctx.textAlign = 'center';
              ctx.textBaseline = isElevated ? 'bottom' : 'top';
              const textOffsetY = isElevated ? -(isMobile ? 10 : 14) : (isMobile ? 10 : 14);

              ctx.fillStyle = '#FFFFFF';
              ctx.globalAlpha = 0.22 * enterAlpha * dissolveAlpha;
              ctx.fillText(cleanText, node.x, node.y + textOffsetY);
            }
          }
        }

        ctx.restore();
      }

      // 7. Focal Guiding Starlight Head (The Continuous Moving Star)
      if (nodeCount > 1 && isTravelling) {
        ctx.save();
        // Needle ray rotating as it travels smoothly along the path
        drawCelestialStar(
          ctx,
          focalStarX,
          focalStarY,
          isMobile ? 16 : 22,
          '#FFFFFF',
          false,
          1.5 * enterAlpha * dissolveAlpha,
          now * 0.003
        );

        // Brilliant core spark
        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = 1.0 * enterAlpha * dissolveAlpha;
        ctx.beginPath();
        ctx.arc(focalStarX, focalStarY, 3.6, 0, Math.PI * 2);
        ctx.fill();

        // Stardust cometary trail following the moving star
        if (activeIdx < nodeCount - 1) {
          const n1 = currentNodes[activeIdx];
          const n2 = currentNodes[activeIdx + 1];
          if (n1 && n2) {
            for (let t = 1; t <= 3; t++) {
              const trailP = Math.max(0, travelProgress - t * 0.04);
              const tx = n1.x + (n2.x - n1.x) * trailP;
              const ty = n1.y + (n2.y - n1.y) * trailP;
              ctx.fillStyle = '#FFFFFF';
              ctx.globalAlpha = (1 - t * 0.3) * 0.8 * enterAlpha * dissolveAlpha;
              ctx.beginPath();
              ctx.arc(tx, ty, 2.0 - t * 0.4, 0, Math.PI * 2);
              ctx.fill();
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
