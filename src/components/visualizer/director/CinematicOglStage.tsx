'use client';

import React, { useEffect, useRef } from 'react';
import { Camera, Geometry, Mesh, Program, Renderer, Transform } from 'ogl';
import { usePlayerStore, type VisualizerMode } from '@/stores/usePlayerStore';
import { getDailyVariation } from '@/engine/director';
import { useThemeLifecycle } from '@/hooks/useThemeLifecycle';
import { hexToRgb } from '@/lib/colorExtractor';

const PARTICLE_VS = `
attribute vec3 position;
attribute float aSeed;
uniform float uTime;
uniform float uTension;
uniform float uRelease;
uniform float uOutro;
uniform float uDpr;
uniform float uMotion;
uniform float uBloom;
varying float vAlpha;

void main() {
  vec3 pos = position;
  float r = length(pos.xy) + 1e-4;
  vec2 dir = pos.xy / r;

  // Anticipation pulls particles softly inward toward center while restraining jitter
  float pull = 1.0 - uTension * 0.42;
  // Drop release expands accumulated energy outward
  float burst = 1.0 + uRelease * 0.48;
  pos.xy = pos.xy * pull * burst;

  float drift = uMotion * (1.0 - uTension * 0.72 - uOutro * 0.65);
  pos.x += sin(uTime * 0.45 + aSeed * 12.0) * 0.03 * drift;
  pos.y += cos(uTime * 0.38 + aSeed * 9.0) * 0.03 * drift;

  gl_Position = vec4(pos.xy, 0.0, 1.0);
  gl_PointSize = (1.8 + aSeed * 2.4 + uRelease * 2.0) * uDpr;
  vAlpha = uBloom * (0.14 + uTension * 0.28 + uRelease * 0.38) * (1.0 - uOutro * 0.85);
}
`;

const PARTICLE_FS = `
precision highp float;
uniform vec3 uColor;
varying float vAlpha;

void main() {
  vec2 d = gl_PointCoord - 0.5;
  float dist = length(d) * 2.0;
  if (dist > 1.0) discard;
  float soft = pow(1.0 - dist, 2.2);
  gl_FragColor = vec4(uColor, soft * vAlpha);
}
`;

const WIREFRAME_VS = `
attribute vec2 position;
uniform float uTension;
uniform float uRelease;
uniform float uAngleRad;
void main() {
  float c = cos(uAngleRad);
  float s = sin(uAngleRad);
  vec2 p = position * 2.0 - 1.0;
  p = mat2(c, -s, s, c) * p * (1.0 - uTension * 0.08 + uRelease * 0.06);
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const WIREFRAME_FS = `
precision highp float;
uniform vec3 uColor;
uniform float uAlpha;
void main() {
  gl_FragColor = vec4(uColor, uAlpha);
}
`;

/**
 * Shared OGL + Pts.js Cinematic Director Overlay:
 * Renders delicate anticipating particles, daily Pts.js Delaunay geometric whispers,
 * drop shockwaves, and outro dimming without altering any theme's core colors.
 */
export function CinematicOglStage({
  activeMode,
  stageRef,
  remixConfig,
}: {
  activeMode: VisualizerMode;
  remixConfig: import('@/lib/remix').Remix;
  stageRef: React.RefObject<HTMLDivElement | null>;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef(activeMode);
  modeRef.current = activeMode;

  const glRefs = useRef<{
    renderer: Renderer;
    scene: Transform;
    camera: Camera;
    particleProg: Program;
    wireProg: Program;
    wireMesh: Mesh;
    lastVariationKey: string;
    lastPausedPaintKey: string;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === 'undefined') return;

    let renderer: Renderer;
    try {
      renderer = new Renderer({
        alpha: true,
        premultipliedAlpha: false,
        antialias: false,
        dpr: Math.min(window.devicePixelRatio || 1, 1.5),
      });
    } catch {
      return;
    }

    const gl = renderer.gl;
    gl.canvas.className = 'w-full h-full block pointer-events-none';
    container.appendChild(gl.canvas);

    const camera = new Camera(gl);
    const scene = new Transform();

    const handleResize = () => {
      renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    };
    handleResize();
    window.addEventListener('resize', handleResize);

    // 1. OGL Geometric Stardust Particles
    const count = 90;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (i % 7) * 0.35;
      const rad = 0.25 + ((i * 37) % 100) / 120;
      positions[i * 3] = Math.cos(angle) * rad;
      positions[i * 3 + 1] = Math.sin(angle) * rad;
      positions[i * 3 + 2] = 0;
      seeds[i] = ((i * 53) % 100) / 100;
    }
    const particleGeo = new Geometry(gl, {
      position: { size: 3, data: positions },
      aSeed: { size: 1, data: seeds },
    });
    const particleProg = new Program(gl, {
      vertex: PARTICLE_VS,
      fragment: PARTICLE_FS,
      transparent: true,
      depthTest: false,
      uniforms: {
        uTime: { value: 0 },
        uBloom: { value: 1 },
        uMotion: { value: 1 },
        uTension: { value: 0 },
        uRelease: { value: 0 },
        uOutro: { value: 0 },
        uDpr: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
        uColor: { value: [1, 1, 1] },
      },
    });
    const particleMesh = new Mesh(gl, { mode: gl.POINTS, geometry: particleGeo, program: particleProg });
    particleMesh.setParent(scene);

    // 2. Pts.js Daily Delaunay Geometric Mesh
    const wireGeo = new Geometry(gl, {
      position: { size: 2, data: new Float32Array(48 * 2) },
    });
    const wireProg = new Program(gl, {
      vertex: WIREFRAME_VS,
      fragment: WIREFRAME_FS,
      transparent: true,
      depthTest: false,
      uniforms: {
        uColor: { value: [1, 1, 1] },
        uAlpha: { value: 0 },
        uTension: { value: 0 },
        uRelease: { value: 0 },
        uAngleRad: { value: 0 },
      },
    });
    const wireMesh = new Mesh(gl, { mode: gl.LINES, geometry: wireGeo, program: wireProg });
    wireMesh.setParent(scene);

    glRefs.current = {
      renderer,
      scene,
      camera,
      particleProg,
      wireProg,
      wireMesh,
      lastVariationKey: '',
      lastPausedPaintKey: '',
    };

    return () => {
      window.removeEventListener('resize', handleResize);
      glRefs.current = null;
      if (gl.canvas.parentElement) {
        gl.canvas.parentElement.removeChild(gl.canvas);
      }
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, []);

  useThemeLifecycle({
    onFrame: (snap) => {
      const ctx = glRefs.current;
      const track = usePlayerStore.getState().currentTrack;
      const mode = modeRef.current;
      const variation = getDailyVariation(mode, track.id || 'default');
      const director = snap.director;
      const tension = director?.dropTension ?? 0;
      const release = director?.dropRelease ?? 0;
      const outro = director?.outroProgress ?? 0;
      const isChapterEnter = director?.outroPhase === 'chapter-enter';

      // Chapter enter/outro fade on stage (keep transform unset so theme `fixed inset-0` aligns to viewport)
      const stage = stageRef.current;
      if (stage) {
        const enterOpacity = isChapterEnter ? Math.min(1, snap.timeMs / 650) : 1;
        const outroFade = 1 - outro * 0.72;
        if (stage.style.transform) stage.style.transform = '';
        stage.style.opacity = String(Math.max(0.08, Math.min(1, enterOpacity * outroFade)).toFixed(3));
      }

      if (!ctx) return;

      const varKey = `${mode}|${track.id}|${variation.dateKey}`;
      if (ctx.lastVariationKey !== varKey) {
        ctx.lastVariationKey = varKey;
        const edges = variation.geometricEdges;
        const lineData = new Float32Array(edges.length * 4);
        for (let i = 0; i < edges.length; i++) {
          lineData[i * 4] = edges[i].x1;
          lineData[i * 4 + 1] = edges[i].y1;
          lineData[i * 4 + 2] = edges[i].x2;
          lineData[i * 4 + 3] = edges[i].y2;
        }
        ctx.wireMesh.geometry = new Geometry(ctx.renderer.gl, {
          position: { size: 2, data: lineData },
        });
      }

      ctx.particleProg.uniforms.uBloom.value = remixConfig.bloom / 100;
      ctx.particleProg.uniforms.uMotion.value = remixConfig.motion / 100;
      const accent = remixConfig.tint ? hexToRgb(remixConfig.tint) : track.palette?.[3] ? hexToRgb(track.palette[3]) : [0.9, 0.94, 1.0];
      ctx.particleProg.uniforms.uTime.value = (snap.clockTimeMs / 1000) * variation.particleDriftBias;
      ctx.particleProg.uniforms.uTension.value = tension;
      ctx.particleProg.uniforms.uRelease.value = release;
      ctx.particleProg.uniforms.uOutro.value = outro;
      ctx.particleProg.uniforms.uColor.value = accent;

      const showWireframe = ['constellation', 'void', 'swiss-editorial'].includes(mode);
      ctx.wireProg.uniforms.uColor.value = accent;
      ctx.wireProg.uniforms.uTension.value = tension;
      ctx.wireProg.uniforms.uRelease.value = release;
      ctx.wireProg.uniforms.uAngleRad.value = (variation.cameraAngleDeg * Math.PI) / 180;
      ctx.wireProg.uniforms.uAlpha.value = showWireframe
        ? (0.045 + tension * 0.08 + release * 0.14) * (1 - outro)
        : 0;

      const pausedPaintKey = `${remixConfig.tint}|${remixConfig.bloom}|${remixConfig.motion}|${varKey}|${showWireframe}|${Math.round(snap.timeMs)}`;
      if (!snap.isPlaying && tension === 0 && release === 0 && outro === 0) {
        if (ctx.lastPausedPaintKey === pausedPaintKey) return;
        ctx.lastPausedPaintKey = pausedPaintKey;
      } else {
        ctx.lastPausedPaintKey = '';
      }

      ctx.renderer.render({ scene: ctx.scene, camera: ctx.camera });
    },
  });

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="fixed inset-0 z-10 pointer-events-none w-screen h-screen"
    />
  );
}
