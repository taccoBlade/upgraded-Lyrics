'use client';

import React, { useEffect, useRef } from 'react';
import type { SynapseNode, SynapseConnection, SynapticSpark, PointCloudVoxel } from './synapseTypes';

interface SynapseCanvasProps {
  albumArt?: string;
  isPlaying: boolean;
  activeLineIndex: number;
  activeWordIndex: number;
  paletteColors?: string[];
}

export function SynapseCanvas({
  albumArt,
  isPlaying,
  activeLineIndex,
  activeWordIndex,
  paletteColors = ['#00F0FF', '#7000FF', '#FF0055', '#00FFA3'],
}: SynapseCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // References for live animation without React re-renders
  const nodesRef = useRef<SynapseNode[]>([]);
  const connectionsRef = useRef<SynapseConnection[]>([]);
  const sparksRef = useRef<SynapticSpark[]>([]);
  const voxelsRef = useRef<PointCloudVoxel[]>([]);
  const beatEnergyRef = useRef<number>(1.0);
  const rotAngleRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pointerPosRef = useRef<{ x: number; y: number; targetX: number; targetY: number }>({
    x: 0,
    y: 0,
    targetX: 0,
    targetY: 0,
  });

  // Trigger high electrical discharge burst when lyric / word changes
  useEffect(() => {
    beatEnergyRef.current = 2.4;

    // Fire sparks from random active nodes
    const nodes = nodesRef.current;
    if (nodes.length > 0) {
      const sparkCount = 18;
      const palette = paletteColors;
      for (let s = 0; s < sparkCount; s++) {
        const sourceNode = nodes[Math.floor(Math.random() * nodes.length)];
        const theta = Math.random() * Math.PI * 2;
        const phi = (Math.random() - 0.5) * Math.PI;
        const speed = Math.random() * 6 + 4;
        sparksRef.current.push({
          x: sourceNode.x,
          y: sourceNode.y,
          z: sourceNode.z,
          vx: Math.cos(theta) * Math.cos(phi) * speed,
          vy: Math.sin(theta) * Math.cos(phi) * speed,
          vz: Math.sin(phi) * speed,
          life: 1.0,
          maxLife: 1.0,
          size: Math.random() * 2.5 + 1.2,
          color: palette[Math.floor(Math.random() * palette.length)],
        });
      }
    }
  }, [activeLineIndex, activeWordIndex, paletteColors]);

  // Extract point cloud from Album Art
  useEffect(() => {
    if (!albumArt) {
      voxelsRef.current = [];
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = albumArt;
    img.onload = () => {
      try {
        const offscreen = document.createElement('canvas');
        const size = 48; // 48x48 = 2304 sample points
        offscreen.width = size;
        offscreen.height = size;
        const ctx = offscreen.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;

        ctx.drawImage(img, 0, 0, size, size);
        const imgData = ctx.getImageData(0, 0, size, size).data;
        const voxels: PointCloudVoxel[] = [];

        // Sample every other pixel to maintain 60 FPS
        for (let y = 0; y < size; y += 2) {
          for (let x = 0; x < size; x += 2) {
            const idx = (y * size + x) * 4;
            const r = imgData[idx];
            const g = imgData[idx + 1];
            const b = imgData[idx + 2];
            const a = imgData[idx + 3] / 255;

            // Brightness determines 3D altitude displacement
            const brightness = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
            if (a > 0.1) {
              const ox = (x / size - 0.5) * 380;
              const oy = (y / size - 0.5) * 380;
              const oz = (brightness - 0.5) * 160;

              voxels.push({
                x: ox,
                y: oy,
                z: oz,
                originX: ox,
                originY: oy,
                originZ: oz,
                targetX: ox,
                targetY: oy,
                targetZ: oz,
                color: `rgba(${r}, ${g}, ${b}, 0.85)`,
                alpha: a,
                size: Math.max(1.2, brightness * 2.8),
              });
            }
          }
        }
        voxelsRef.current = voxels;
      } catch {
        // Safe fallback on CORS tainted image
        voxelsRef.current = [];
      }
    };
  }, [albumArt]);

  // Main Canvas & WebGL / 2D animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let width = 0;
    let height = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    // Initialize 3D Neural Nodes in concentric volumetric lobes
    const nodeCount = 85;
    const nodes: SynapseNode[] = [];
    const colors = paletteColors;

    for (let i = 0; i < nodeCount; i++) {
      const radius = 180 + Math.random() * 260;
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.5) * Math.PI;

      nodes.push({
        x: Math.cos(theta) * Math.cos(phi) * radius,
        y: Math.sin(theta) * Math.cos(phi) * radius * 0.65,
        z: Math.sin(phi) * radius,
        vx: (Math.random() - 0.5) * 0.6,
        vy: (Math.random() - 0.5) * 0.5,
        vz: (Math.random() - 0.5) * 0.6,
        radius: Math.random() * 2.5 + 2,
        baseRadius: Math.random() * 2.5 + 2,
        energy: Math.random(),
        pulsePhase: Math.random() * Math.PI * 2,
        clusterId: Math.floor(Math.random() * 4),
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }
    nodesRef.current = nodes;

    // Connect nodes into synaptic axons based on proximity
    const connections: SynapseConnection[] = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const dx = nodes[i].x - nodes[j].x;
        const dy = nodes[i].y - nodes[j].y;
        const dz = nodes[i].z - nodes[j].z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist < 140) {
          connections.push({
            a: i,
            b: j,
            strength: Math.max(0.1, 1 - dist / 140),
            pulseProgress: Math.random(),
            pulseSpeed: 0.008 + Math.random() * 0.015,
            active: Math.random() > 0.4,
          });
        }
      }
    }
    connectionsRef.current = connections;

    // Pointer move listener for interactive 3D camera drift
    const handlePointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      pointerPosRef.current.targetX = nx * 0.35;
      pointerPosRef.current.targetY = ny * 0.35;
    };
    window.addEventListener('pointermove', handlePointerMove);

    let lastTime = performance.now();

    // 3D Projection Helper
    const fov = 480;
    const project = (x: number, y: number, z: number, cx: number, cy: number) => {
      const zoom = fov / (fov + z);
      return {
        px: cx + x * zoom,
        py: cy + y * zoom,
        scale: zoom,
        visible: z > -fov * 0.9,
      };
    };

    // Render loop
    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      ctx.save();
      ctx.scale(dpr, dpr);

      // Deep obsidian void with dynamic neural fog wash
      ctx.fillStyle = '#05040a';
      ctx.fillRect(0, 0, width, height);

      // Smooth pointer camera tilt
      pointerPosRef.current.x += (pointerPosRef.current.targetX - pointerPosRef.current.x) * 0.05;
      pointerPosRef.current.y += (pointerPosRef.current.targetY - pointerPosRef.current.y) * 0.05;

      // Continuous 3D orbital drift
      const speedMultiplier = isPlaying ? 1.0 : 0.2;
      rotAngleRef.current.y += (0.15 * speedMultiplier) * dt + pointerPosRef.current.x * 0.02;
      rotAngleRef.current.x = pointerPosRef.current.y * 0.4 + Math.sin(now * 0.0004) * 0.08;

      const cosY = Math.cos(rotAngleRef.current.y);
      const sinY = Math.sin(rotAngleRef.current.y);
      const cosX = Math.cos(rotAngleRef.current.x);
      const sinX = Math.sin(rotAngleRef.current.x);

      // Decay beat energy
      beatEnergyRef.current = Math.max(1.0, beatEnergyRef.current - dt * 2.5);
      const energy = beatEnergyRef.current;

      const cx = width * 0.5;
      const cy = height * 0.5;

      // 1. Draw volumetric neural core glow in center
      const coreGradient = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(width, height) * 0.45);
      coreGradient.addColorStop(0, `rgba(112, 0, 255, ${0.12 * energy})`);
      coreGradient.addColorStop(0.35, `rgba(0, 240, 255, ${0.05 * energy})`);
      coreGradient.addColorStop(1, 'rgba(5, 4, 10, 0)');
      ctx.fillStyle = coreGradient;
      ctx.fillRect(0, 0, width, height);

      // 2. Transform & Update Neural Nodes
      const projectedNodes: { px: number; py: number; scale: number; z: number; color: string; r: number }[] = [];
      const currentNodes = nodesRef.current;

      for (let i = 0; i < currentNodes.length; i++) {
        const node = currentNodes[i];

        // Organic oscillation
        node.pulsePhase += (isPlaying ? 1.8 : 0.5) * dt;
        node.x += node.vx * speedMultiplier;
        node.y += node.vy * speedMultiplier;
        node.z += node.vz * speedMultiplier;

        // Bounding orbit sphere constraint
        const dist = Math.sqrt(node.x * node.x + node.y * node.y + node.z * node.z);
        if (dist > 360) {
          node.vx *= -1;
          node.vy *= -1;
          node.vz *= -1;
        }

        // Apply 3D Rotation Matrix
        // Y-axis rotation
        const x1 = node.x * cosY - node.z * sinY;
        const z1 = node.z * cosY + node.x * sinY;
        // X-axis rotation
        const y2 = node.y * cosX - z1 * sinX;
        const z2 = z1 * cosX + node.y * sinX;

        const proj = project(x1, y2, z2, cx, cy);
        const pulse = 1 + Math.sin(node.pulsePhase) * 0.25 * energy;
        projectedNodes.push({
          px: proj.px,
          py: proj.py,
          scale: proj.scale,
          z: z2,
          color: node.color,
          r: node.baseRadius * proj.scale * pulse * (energy > 1.2 ? 1.4 : 1.0),
        });
      }

      // 3. Render Synaptic Axon Connections with Live Electric Signals
      ctx.lineWidth = 1;
      const currentConnections = connectionsRef.current;

      for (let c = 0; c < currentConnections.length; c++) {
        const conn = currentConnections[c];
        const pA = projectedNodes[conn.a];
        const pB = projectedNodes[conn.b];

        if (!pA || !pB || pA.z < -fov * 0.8 || pB.z < -fov * 0.8) continue;

        const avgZ = (pA.z + pB.z) * 0.5;
        const depthAlpha = Math.max(0.04, Math.min(0.45, (avgZ + 300) / 600));

        // Draw Axon Filament
        ctx.beginPath();
        ctx.moveTo(pA.px, pA.py);
        ctx.lineTo(pB.px, pB.py);
        ctx.strokeStyle = `rgba(0, 240, 255, ${depthAlpha * conn.strength * (energy > 1.2 ? 1.5 : 0.8)})`;
        ctx.stroke();

        // Animate Electric Action Potential Traveling Along Axon
        if (conn.active) {
          conn.pulseProgress = (conn.pulseProgress + conn.pulseSpeed * speedMultiplier * (energy > 1.2 ? 2.0 : 1.0)) % 1;
          const prog = conn.pulseProgress;
          const sparkX = pA.px + (pB.px - pA.px) * prog;
          const sparkY = pA.py + (pB.py - pA.py) * prog;
          const sparkSize = Math.max(1, 2.5 * pA.scale * energy);

          ctx.beginPath();
          ctx.arc(sparkX, sparkY, sparkSize, 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.shadowColor = '#00F0FF';
          ctx.shadowBlur = 8;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }

      // 4. Render 3D Point Cloud Album Art (if loaded)
      const currentVoxels = voxelsRef.current;
      if (currentVoxels.length > 0) {
        // Sort voxels by depth
        for (let v = 0; v < currentVoxels.length; v++) {
          const vox = currentVoxels[v];
          // Gentle breathing float
          const floatOffset = Math.sin(now * 0.0015 + v * 0.05) * 4 * energy;
          const vy = vox.y + floatOffset;

          const x1 = vox.x * cosY - vox.z * sinY;
          const z1 = vox.z * cosY + vox.x * sinY;
          const y2 = vy * cosX - z1 * sinX;
          const z2 = z1 * cosX + vy * sinX;

          const proj = project(x1, y2, z2 - 80, cx, cy);
          if (proj.visible) {
            ctx.beginPath();
            ctx.arc(proj.px, proj.py, Math.max(0.8, vox.size * proj.scale), 0, Math.PI * 2);
            ctx.fillStyle = vox.color;
            ctx.globalAlpha = Math.max(0.15, Math.min(0.9, (z2 + 400) / 800));
            ctx.fill();
            ctx.globalAlpha = 1.0;
          }
        }
      }

      // 5. Render Synaptic Spark Particles (Burst Sparks)
      const sparks = sparksRef.current;
      for (let s = sparks.length - 1; s >= 0; s--) {
        const spark = sparks[s];
        spark.life -= dt * 1.5;
        if (spark.life <= 0) {
          sparks.splice(s, 1);
          continue;
        }

        spark.x += spark.vx;
        spark.y += spark.vy;
        spark.z += spark.vz;

        const x1 = spark.x * cosY - spark.z * sinY;
        const z1 = spark.z * cosY + spark.x * sinY;
        const y2 = spark.y * cosX - z1 * sinX;
        const z2 = z1 * cosX + spark.y * sinX;

        const proj = project(x1, y2, z2, cx, cy);
        if (proj.visible) {
          const alpha = spark.life / spark.maxLife;
          ctx.beginPath();
          ctx.arc(proj.px, proj.py, spark.size * proj.scale, 0, Math.PI * 2);
          ctx.fillStyle = spark.color;
          ctx.globalAlpha = alpha;
          ctx.shadowColor = spark.color;
          ctx.shadowBlur = 10;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.globalAlpha = 1.0;
        }
      }

      // 6. Render Synapse Core Nodes with Multi-Layer Glow
      for (let i = 0; i < projectedNodes.length; i++) {
        const pn = projectedNodes[i];
        if (pn.z < -fov * 0.9) continue;

        ctx.beginPath();
        ctx.arc(pn.px, pn.py, pn.r, 0, Math.PI * 2);
        ctx.fillStyle = pn.color;
        ctx.shadowColor = pn.color;
        ctx.shadowBlur = 12 * energy;
        ctx.fill();

        // Hot white electric nucleus
        ctx.beginPath();
        ctx.arc(pn.px, pn.py, Math.max(0.6, pn.r * 0.45), 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, [isPlaying, paletteColors]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-auto select-none"
      style={{ zIndex: 0 }}
    />
  );
}
export default SynapseCanvas;
