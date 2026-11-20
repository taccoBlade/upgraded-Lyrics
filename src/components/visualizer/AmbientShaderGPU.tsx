'use client';

import React, { useRef, useEffect } from 'react';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { hexToRgb, type RGBColor } from '@/lib/colorExtractor';

const WGSL_SOURCE = `
struct VertexOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs_main(@builtin(vertex_index) vertex_index: u32) -> VertexOutput {
  var pos = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0)
  );
  var out: VertexOutput;
  out.position = vec4f(pos[vertex_index], 0.0, 1.0);
  out.uv = (pos[vertex_index] + vec2f(1.0, 1.0)) * 0.5;
  return out;
}

struct Uniforms {
  resolution: vec2f,
  time: f32,
  pad: f32,
  color0: vec4f,
  color1: vec4f,
  color2: vec4f,
  color3: vec4f,
};

@group(0) @binding(0) var<uniform> u: Uniforms;

fn mod289_3(x: vec3f) -> vec3f {
  return x - floor(x * (1.0 / 289.0)) * 289.0;
}

fn mod289_2(x: vec2f) -> vec2f {
  return x - floor(x * (1.0 / 289.0)) * 289.0;
}

fn permute(x: vec3f) -> vec3f {
  return mod289_3(((x * 34.0) + 1.0) * x);
}

fn snoise(v: vec2f) -> f32 {
  let C = vec4f(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  let i_val = floor(v + dot(v, C.yy));
  let x0 = v - i_val + dot(i_val, C.xx);
  var i1: vec2f;
  if (x0.x > x0.y) {
    i1 = vec2f(1.0, 0.0);
  } else {
    i1 = vec2f(0.0, 1.0);
  }
  var x12 = vec4f(x0.x, x0.y, x0.x, x0.y) + vec4f(C.x, C.x, C.z, C.z);
  x12 = vec4f(x12.xy - i1, x12.zw);
  let i_mod = mod289_2(i_val);
  let p = permute(permute(vec3f(0.0, i1.y, 1.0) + i_mod.y) + vec3f(0.0, i1.x, 1.0) + i_mod.x);
  var m = max(vec3f(0.5, 0.5, 0.5) - vec3f(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), vec3f(0.0, 0.0, 0.0));
  m = m * m;
  m = m * m;
  let x = 2.0 * fract(p * C.www) - 1.0;
  let h = abs(x) - 0.5;
  let ox = floor(x + 0.5);
  let a0 = x - ox;
  m = m * (1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h));
  var g: vec3f;
  g.x = a0.x * x0.x + h.x * x0.y;
  let g_yz = a0.yz * vec2f(x12.x, x12.z) + h.yz * vec2f(x12.y, x12.w);
  g.y = g_yz.x;
  g.z = g_yz.y;
  return 130.0 * dot(m, g);
}

fn fbm(p_in: vec2f) -> f32 {
  var p = p_in;
  var f: f32 = 0.0;
  f += 0.5000 * snoise(p);
  p = p * 2.02;
  f += 0.2500 * snoise(p);
  p = p * 2.03;
  f += 0.1250 * snoise(p);
  return f;
}

fn hash(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, vec3f(p3.y, p3.z, p3.x) + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let t = u.time * 0.07;
  let q = vec2f(fbm(uv + vec2f(0.0, t * 0.3)), fbm(uv + vec2f(5.2, 1.3 - t * 0.2)));
  let r = vec2f(fbm(uv + 3.0 * q + vec2f(1.7, 9.2) + t * 0.15), fbm(uv + 3.0 * q + vec2f(8.3, 2.8) - t * 0.15));
  let f = fbm(uv + 3.5 * r);

  var color = mix(u.color0.rgb, u.color1.rgb, clamp(length(q), 0.0, 1.0));
  color = mix(color, u.color2.rgb, clamp(abs(r.x) * 1.2, 0.0, 1.0));
  color = mix(color, u.color3.rgb, clamp(f * f * 2.2, 0.0, 1.0));

  let centered = uv - 0.5;
  let vignette = 1.0 - dot(centered, centered) * 0.45;
  color = color * vignette;

  let grain = (hash(uv * u.resolution + fract(u.time * 0.73)) - 0.5) * 0.032;
  color = color + vec3f(grain, grain, grain);

  return vec4f(clamp(color, vec3f(0.0, 0.0, 0.0), vec3f(1.0, 1.0, 1.0)), 1.0);
}
`;

export interface AmbientShaderGPUProps {
  className?: string;
  onError?: () => void;
}

export function AmbientShaderGPU({ className = '', onError }: AmbientShaderGPUProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const palette = currentTrack?.palette;

  const currentColorsRef = useRef<[RGBColor, RGBColor, RGBColor, RGBColor]>([
    [26 / 255, 38 / 255, 57 / 255],
    [35 / 255, 43 / 255, 85 / 255],
    [76 / 255, 61 / 255, 89 / 255],
    [120 / 255, 85 / 255, 110 / 255],
  ]);

  const targetColorsRef = useRef<[RGBColor, RGBColor, RGBColor, RGBColor]>([
    [26 / 255, 38 / 255, 57 / 255],
    [35 / 255, 43 / 255, 85 / 255],
    [76 / 255, 61 / 255, 89 / 255],
    [120 / 255, 85 / 255, 110 / 255],
  ]);

  useEffect(() => {
    if (palette && palette.length >= 4) {
      targetColorsRef.current = [
        hexToRgb(palette[0]),
        hexToRgb(palette[1]),
        hexToRgb(palette[2]),
        hexToRgb(palette[3]),
      ];
    }
  }, [palette]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let destroyed = false;
    let animId: number;
    let device: any = null;

    const initWebGPU = async () => {
      try {
        if (typeof navigator === 'undefined' || !('gpu' in navigator)) {
          onError?.();
          return;
        }

        const gpu = (navigator as any).gpu;
        const adapter = await gpu.requestAdapter();
        if (!adapter || destroyed) {
          onError?.();
          return;
        }

        device = await adapter.requestDevice();
        if (!device || destroyed) {
          onError?.();
          return;
        }

        const context = (canvas as any).getContext('webgpu');
        if (!context) {
          onError?.();
          return;
        }

        const format = gpu.getPreferredCanvasFormat();
        context.configure({
          device,
          format,
          alphaMode: 'premultiplied',
        });

        const shaderModule = device.createShaderModule({
          code: WGSL_SOURCE,
        });

        const pipeline = device.createRenderPipeline({
          layout: 'auto',
          vertex: {
            module: shaderModule,
            entryPoint: 'vs_main',
          },
          fragment: {
            module: shaderModule,
            entryPoint: 'fs_main',
            targets: [{ format }],
          },
          primitive: {
            topology: 'triangle-list',
          },
        });

        // Uniform buffer: 20 floats * 4 bytes = 80 bytes
        const uniformBuffer = device.createBuffer({
          size: 80,
          usage: 0x0040 | 0x0008, // GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        });

        const bindGroup = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            {
              binding: 0,
              resource: { buffer: uniformBuffer },
            },
          ],
        });

        console.log('[GATEKEEP] Using webgpu renderer');

        const startTime = performance.now();
        const uniformData = new Float32Array(20);

        const render = (now: number) => {
          if (destroyed) return;

          // Smoothly lerp colors
          const lerpSpeed = 0.05;
          for (let i = 0; i < 4; i++) {
            currentColorsRef.current[i][0] += (targetColorsRef.current[i][0] - currentColorsRef.current[i][0]) * lerpSpeed;
            currentColorsRef.current[i][1] += (targetColorsRef.current[i][1] - currentColorsRef.current[i][1]) * lerpSpeed;
            currentColorsRef.current[i][2] += (targetColorsRef.current[i][2] - currentColorsRef.current[i][2]) * lerpSpeed;
          }

          const w = canvas.clientWidth;
          const h = canvas.clientHeight;
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const pixelW = Math.max(1, Math.floor(w * dpr));
          const pixelH = Math.max(1, Math.floor(h * dpr));

          if (canvas.width !== pixelW || canvas.height !== pixelH) {
            canvas.width = pixelW;
            canvas.height = pixelH;
          }

          const elapsedSec = (now - startTime) * 0.001;

          // Pack uniform buffer data:
          // [0, 1]: resolution vec2f
          // [2]: time f32
          // [3]: pad f32
          // [4..7]: color0 vec4f
          // [8..11]: color1 vec4f
          // [12..15]: color2 vec4f
          // [16..19]: color3 vec4f
          uniformData[0] = pixelW;
          uniformData[1] = pixelH;
          uniformData[2] = elapsedSec;
          uniformData[3] = 0;

          for (let i = 0; i < 4; i++) {
            const base = 4 + i * 4;
            uniformData[base] = currentColorsRef.current[i][0];
            uniformData[base + 1] = currentColorsRef.current[i][1];
            uniformData[base + 2] = currentColorsRef.current[i][2];
            uniformData[base + 3] = 1.0;
          }

          device.queue.writeBuffer(uniformBuffer, 0, uniformData);

          const commandEncoder = device.createCommandEncoder();
          const textureView = context.getCurrentTexture().createView();

          const passEncoder = commandEncoder.beginRenderPass({
            colorAttachments: [
              {
                view: textureView,
                clearValue: { r: 0, g: 0, b: 0, a: 1 },
                loadOp: 'clear',
                storeOp: 'store',
              },
            ],
          });

          passEncoder.setPipeline(pipeline);
          passEncoder.setBindGroup(0, bindGroup);
          passEncoder.draw(3);
          passEncoder.end();

          device.queue.submit([commandEncoder.finish()]);

          animId = requestAnimationFrame(render);
        };

        animId = requestAnimationFrame(render);
      } catch (err) {
        console.warn('[WebGPU] Init error, falling back to WebGL:', err);
        onError?.();
      }
    };

    initWebGPU();

    return () => {
      destroyed = true;
      if (animId) cancelAnimationFrame(animId);
      if (device) {
        try {
          device.destroy();
        } catch {}
      }
    };
  }, [onError]);

  return (
    <canvas
      ref={canvasRef}
      className={`fixed inset-0 w-full h-full pointer-events-none -z-30 ${className}`}
      aria-hidden="true"
    />
  );
}
