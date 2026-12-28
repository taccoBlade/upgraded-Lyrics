'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Mesh, Program, Renderer, Texture, Transform, Triangle } from 'ogl';
import {
  type DaastaanCameraPose,
  type DaastaanQualityTier,
  type DaastaanTransitionId,
  type MutableAtmosphereState,
} from './daastaanModel';
import heroPlate from './plates/courtyard-hero.webp';
import depthPlate from './plates/courtyard-depth.webp';
import portraitPlate from './plates/courtyard-portrait.webp';
import portraitDepthPlate from './plates/courtyard-portrait-depth.webp';
import jaaliMaskPlate from './plates/jaali-mask.webp';
import mehfilPlate from './plates/mehfil-lake.webp';

const plateSrc = (p: string | { src: string }) => (typeof p === 'string' ? p : p.src);
const HERO_URL = plateSrc(heroPlate);
const DEPTH_URL = plateSrc(depthPlate);
const PORTRAIT_URL = plateSrc(portraitPlate);
const PORTRAIT_DEPTH_URL = plateSrc(portraitDepthPlate);
const JAALI_URL = plateSrc(jaaliMaskPlate);
const MEHFIL_URL = plateSrc(mehfilPlate);

export interface DaastaanCanvasUniformState {
  timeSec: number;
  atmosphere: MutableAtmosphereState;
  camera: DaastaanCameraPose;
  isPortrait: boolean;
  transitionActive: boolean;
  transitionType: DaastaanTransitionId;
  handoverMask: number;
  swapProgress: number;
  movement: number;
  sweepProgress: number;
  curtainDir: number;
  mehfilMix: number;
  momentCloudPart: number;
  momentLampSwell: number;
  momentShadowShift: number;
  momentPetalProgress: number; // 0 = inactive, 0..1 drifting across foreground
  momentReflectionBoost: number;
  instrumentalReflection: number;
  bassEnergy: number;
  isPlaying: boolean;
  useMehfilAsset: boolean;
  outgoingArtUrl: string;
  incomingArtUrl: string;
}

const VERT_SRC = `
attribute vec2 position;
attribute vec2 uv;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uColorTex;
uniform sampler2D uDepthTex;
uniform sampler2D uJaaliTex;
uniform sampler2D uMehfilTex;
uniform sampler2D uArtOutTex;
uniform sampler2D uArtInTex;

uniform vec2 uResolution;
uniform vec2 uPlateSize;
uniform vec2 uMehfilSize;
uniform float uHasColor;
uniform float uHasDepth;
uniform float uHasJaali;
uniform float uHasMehfil;
uniform float uHasArtOut;
uniform float uHasArtIn;
uniform float uIsPortrait;
uniform float uQuality; // 0=low, 0.5=med, 1=high

uniform float uTime;
uniform vec2 uCamPan;
uniform float uCamZoom;
uniform float uParallax;
uniform float uVignette;

uniform vec3 uSkyTint;
uniform vec3 uHorizonTint;
uniform float uGradeWarmth;
uniform float uMoonStrength;
uniform float uLampIntensity;
uniform float uRain;
uniform float uWaterMotion;
uniform float uHazeDensity;
uniform float uCurtainBreeze;
uniform float uShadowDepth;
uniform float uExposure;

uniform float uCurtainSweep;      // 0..1 foreground maroon silk crossing
uniform float uCurtainDir;        // +1 or -1
uniform float uPassageDark;       // 0..1 carved arch shadow wipe envelope
uniform float uPassageProgress;   // 0..1 continuous dolly through cusped archway
uniform float uEmberMix;          // 0..1 dim lamps -> rise embers -> ignite
uniform float uSwapProgress;      // 0..1 artwork/mood handover midpoint
uniform float uJharokhaFrame;     // 0..1 carved jharokha window frame & sill
uniform float uManuscriptVeil;    // 0..1 fibrous deckle-edged translucent parchment veil
uniform float uReflectionMix;     // 0..1 album art reflection inside pool
uniform float uMehfilMix;         // 0..1 secret moonlit lake reveal

uniform float uCloudPart;         // 0..1 THE MOMENT moonlight parting
uniform float uLampSwell;         // 0..1 THE MOMENT courtyard lamp bloom
uniform float uShadowShift;       // 0..1 THE MOMENT drifting shadow angle
uniform float uPetalProgress;     // 0=off, 0..1 flower petal crossing foreground
uniform float uBass;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p *= 2.04;
    a *= 0.5;
  }
  return v;
}

// Signed distance to a sculpted multi-foil cusped Mughal/Rajput archway opening.
// Uses polar angle parameterization for even cusp spacing up to the ogee crown,
// and finite-difference gradient normalization so edges stay razor-smooth on WebGL1/2.
float mughalCuspedArchRaw(vec2 p, float halfW, float springY, float archH, float sillY, float cusps, float hasSill) {
  float ax = abs(p.x);
  float hw = max(0.04, halfW);
  float ah = max(0.04, archH);

  // Lower vertical colonnette shaft (subtle flared capital & base only on framed jharokha windows)
  float dc = (p.y - springY) / 0.036;
  float db = (p.y - sillY) / 0.042;
  float capBulge = exp(-(dc * dc)) * (hw * 0.055) * hasSill;
  float baseBulge = exp(-(db * db)) * (hw * 0.060) * hasSill;
  float pillarWall = ax - (hw - capBulge - baseBulge);

  // Upper engrailed multi-foil ogee arch parameterized by polar angle from springer (0) to crown (PI/2)
  float dy = max(0.0, p.y - springY);
  vec2 q = vec2(ax / hw, dy / ah);
  float r = length(q);
  float ang = atan(q.y, max(0.0001, q.x));
  float tCrown = sin(ang);
  float ogee = 1.0 + 0.13 * (tCrown * tCrown * tCrown * tCrown * tCrown * tCrown);
  float fadeEnds = smoothstep(0.0, 0.24, ang) * smoothstep(1.5708, 1.32, ang);
  float cuspArc = sqrt(abs(sin(ang * cusps)) + 0.10) - 0.316;
  float rTarget = ogee + cuspArc * 0.068 * fadeEnds;
  float archWall = (r - rTarget) * min(hw, ah);

  // Continuous join across spring line so horizontal edges never pinch or flicker
  float k = clamp((p.y - springY + 0.025) / 0.05, 0.0, 1.0);
  float bodyDist = mix(pillarWall, archWall, k * k * (3.0 - 2.0 * k));
  if (hasSill > 0.5) {
    float sillDist = sillY - p.y;
    return max(bodyDist, sillDist);
  }
  return bodyDist;
}

float mughalCuspedArchDist(vec2 p, float halfW, float springY, float archH, float sillY, float cusps, float hasSill) {
  float d = mughalCuspedArchRaw(p, halfW, springY, archH, sillY, cusps, hasSill);
  float eps = 0.003;
  float gx = mughalCuspedArchRaw(p + vec2(eps, 0.0), halfW, springY, archH, sillY, cusps, hasSill) - d;
  float gy = mughalCuspedArchRaw(p + vec2(0.0, eps), halfW, springY, archH, sillY, cusps, hasSill) - d;
  float gLen = max(0.45, length(vec2(gx, gy)) / eps);
  return d / gLen;
}

// Cover-fit UVs preserving exact plate aspect ratio with safe zoom overscan
vec2 coverUv(vec2 uv, vec2 res, vec2 imgSize, float zoom) {
  float rCanvas = res.x / max(res.y, 1.0);
  float rImg = imgSize.x / max(imgSize.y, 1.0);
  vec2 scale = vec2(1.0);
  if (rCanvas > rImg) {
    scale.y = rImg / rCanvas;
  } else {
    scale.x = rCanvas / rImg;
  }
  return (uv - 0.5) * scale / max(zoom, 1.0) + 0.5;
}

// Layered raindrop ripple normal perturbation on reflective water
float rainRipples(vec2 uv, float t, float intensity) {
  if (intensity <= 0.02) return 0.0;
  float sum = 0.0;
  int rings = uQuality > 0.7 ? 5 : 3;
  for (int i = 0; i < 5; i++) {
    if (i >= rings) break;
    float fi = float(i);
    float period = 1.85 + fi * 0.37;
    float phase = fract(t / period + fi * 0.31);
    float cell = floor(t / period + fi * 0.31);
    vec2 center = vec2(
      0.16 + 0.68 * hash21(vec2(cell + fi * 7.1, 13.7)),
      0.03 + 0.25 * hash21(vec2(cell * 3.3, fi * 5.9 + 2.1))
    );
    vec2 d = (uv - center) * vec2(uResolution.x / max(uResolution.y, 1.0), 1.8);
    float dist = length(d);
    float ringR = phase * 0.16;
    float ring = sin((dist - ringR) * 140.0) * exp(-abs(dist - ringR) * 52.0);
    sum += ring * (1.0 - phase) * intensity;
  }
  return sum;
}

// Delicate layered diagonal monsoon rain needles catching moonlight
float monsoonStreaks(vec2 uv, float t, float intensity) {
  if (intensity <= 0.03) return 0.0;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 st = uv * vec2(aspect, 1.0);
  // Shear in isotropic space BEFORE grid scaling so rain slants cleanly (~12 deg)
  vec2 slanted = vec2(st.x + st.y * 0.21, st.y);
  float res = 0.0;

  // Layer 1: distant fine monsoon sheet
  vec2 r1 = slanted * vec2(38.0, 4.4);
  r1.y += t * 9.8;
  vec2 id1 = floor(r1);
  vec2 f1 = fract(r1);
  float rnd1 = hash21(id1);
  if (rnd1 > 1.0 - intensity * 0.48) {
    float cx = 0.16 + fract(rnd1 * 13.7) * 0.68;
    float xLine = smoothstep(0.036, 0.0, abs(f1.x - cx));
    float yLine = smoothstep(0.0, 0.28, f1.y) * smoothstep(0.96, 0.34, f1.y);
    res += xLine * yLine * 0.22;
  }

  // Layer 2: sparser closer silver needles
  if (uQuality > 0.15) {
    vec2 r2 = slanted * vec2(20.0, 2.5);
    r2.y += t * 14.2;
    vec2 id2 = floor(r2);
    vec2 f2 = fract(r2);
    float rnd2 = hash21(id2 + 23.1);
    if (rnd2 > 1.0 - intensity * 0.28) {
      float cx = 0.18 + fract(rnd2 * 9.3) * 0.64;
      float xLine = smoothstep(0.032, 0.0, abs(f2.x - cx));
      float yLine = smoothstep(0.0, 0.24, f2.y) * smoothstep(0.92, 0.28, f2.y);
      res += xLine * yLine * 0.30;
    }
  }
  return res * intensity;
}

// Suspended golden dust motes & rising amber embers (budgeted cleanly per tier)
vec3 dustAndEmbers(vec2 uv, float t, float dustStrength, float emberStrength) {
  if (dustStrength <= 0.01 && emberStrength <= 0.01) return vec3(0.0);
  vec3 acc = vec3(0.0);
  int count = uQuality > 0.7 ? 10 : (uQuality > 0.3 ? 6 : 3);
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  for (int i = 0; i < 10; i++) {
    if (i >= count) break;
    float fi = float(i);
    float speed = 0.018 + hash21(vec2(fi, 4.1)) * 0.036;
    vec2 base = vec2(
      hash21(vec2(fi * 3.1, 1.7)),
      hash21(vec2(fi * 7.7, 9.3))
    );
    float sway = sin(t * (0.35 + fi * 0.05) + fi * 2.1) * 0.028;
    vec2 pos = vec2(
      fract(base.x + sway + t * (emberStrength > 0.05 ? 0.022 : 0.006)),
      fract(base.y + t * speed * (1.0 + emberStrength * 3.2))
    );
    vec2 d = (uv - pos) * vec2(aspect, 1.0);
    float d2 = dot(d, d);
    if (d2 > 0.0025) continue;
    float twinkle = 0.55 + 0.45 * sin(t * (1.1 + fi * 0.2) + fi * 5.0);
    float rDust = 0.0026 + hash21(vec2(fi, 8.8)) * 0.0026;
    float g = exp(-d2 / (rDust * rDust * 3.0));
    acc += vec3(0.90, 0.80, 0.62) * g * dustStrength * twinkle;
    if (emberStrength > 0.01) {
      float rEmb = rDust * 1.85;
      float ge = exp(-d2 / (rEmb * rEmb * 2.8));
      acc += vec3(1.0, 0.56, 0.20) * ge * emberStrength * (0.75 + 0.25 * twinkle);
    }
  }
  return acc;
}

// Matte pleated maroon silk drape with woven muted brass hem (zero neon laser seams)
vec4 evalSilkCurtain(vec2 uv, float edgeX, float sideSign, float t, float breeze, float zariGain) {
  float fold = sin(uv.y * 4.0 + t * (0.42 + breeze * 0.28)) * 0.015 * breeze
             + sin(uv.y * 7.8 - t * 0.65) * 0.006 * breeze;
  float drapeCurve = (1.0 - uv.y) * 0.022 * sideSign;
  float edge = edgeX + fold + drapeCurve;
  float distFromEdge = (uv.x - edge) * sideSign;
  if (distFromEdge < -0.025) return vec4(0.0);

  float alpha = smoothstep(-0.018, 0.026, distFromEdge);
  float pleats = 0.5 + 0.5 * sin(distFromEdge * 26.0 + sin(uv.y * 2.4) * 1.4 + t * 0.45);
  float deepFold = 0.5 + 0.5 * cos(distFromEdge * 11.0 - uv.y * 1.8);
  vec3 deepSilk = vec3(0.095, 0.018, 0.032);
  vec3 litSilk = vec3(0.24, 0.052, 0.074);
  vec3 silk = mix(deepSilk, litSilk, pleats * 0.52 + deepFold * 0.18);
  // Subtle woven antique-gold brocade thread near trailing border (soft, restrained)
  float zariBand = exp(-abs(distFromEdge - 0.028) * 135.0) * (0.55 + 0.45 * sin(uv.y * 180.0));
  silk = mix(silk, vec3(0.56, 0.42, 0.22), zariBand * zariGain * 0.48);
  float finalA = alpha * (0.56 + 0.24 * pleats);
  return vec4(silk, finalA);
}

void main() {
  vec2 baseUv = coverUv(vUv, uResolution, uPlateSize, uCamZoom);
  vec2 pan = uCamPan;
  baseUv = clamp(baseUv + pan, 0.002, 0.998);

  // Depth-based 3D parallax displacement (exact Blender linear Z-depth: 0=near, 1=far)
  float depth = uHasDepth > 0.5 ? texture2D(uDepthTex, baseUv).r : (0.25 + 0.65 * vUv.y);
  vec2 drift = vec2(
    sin(uTime * 0.11) * 0.22 + uCamPan.x * 18.0,
    cos(uTime * 0.09) * 0.10 - uCamPan.y * 12.0
  );
  vec2 paraUv = clamp(baseUv - drift * (1.0 - depth) * uParallax, 0.002, 0.998);

  // Perspective-matched pool region mask computed in PLATE space (paraUv) from exact Blender camera projections
  float poolBottom = uIsPortrait > 0.5 ? 0.286 : 0.0;
  float poolTop = uIsPortrait > 0.5 ? 0.397 : 0.262;
  float ySpan = max(0.01, poolTop - poolBottom);
  float yNorm = clamp((paraUv.y - poolBottom) / ySpan, 0.0, 1.0);
  float poolCenterX = uIsPortrait > 0.5
    ? mix(0.496, 0.500, yNorm)
    : mix(0.487, 0.500, yNorm);
  float halfW = uIsPortrait > 0.5
    ? mix(0.421, 0.145, yNorm)
    : mix(0.299, 0.114, yNorm);
  float poolMaskY = smoothstep(poolBottom - 0.010, poolBottom + 0.010, paraUv.y)
                  * smoothstep(poolTop + 0.010, poolTop - 0.014, paraUv.y);
  float poolMaskX = smoothstep(halfW + 0.014, halfW - 0.018, abs(paraUv.x - poolCenterX));
  float poolMask = poolMaskY * poolMaskX * (1.0 - uMehfilMix * 0.92);

  // Gentle water ripples + monsoon droplet rings
  float waveA = sin(paraUv.y * 105.0 - uTime * (1.05 + uWaterMotion * 0.5) + paraUv.x * 18.0);
  float waveB = cos(paraUv.x * 68.0 + uTime * 0.85 - paraUv.y * 56.0);
  float rippleDrop = rainRipples(paraUv, uTime, uRain);
  float waterDisp = (waveA * 0.5 + waveB * 0.5) * 0.0018 * uWaterMotion + rippleDrop * 0.0075;

  vec2 sampleUv = paraUv;
  if (poolMask > 0.01) {
    sampleUv.x += waterDisp * poolMask * 1.4;
    sampleUv.y += waterDisp * poolMask * 0.7;
  }

  vec3 col = uHasColor > 0.5 ? texture2D(uColorTex, clamp(sampleUv, 0.002, 0.998)).rgb : vec3(0.05, 0.07, 0.13);

  // Live album artwork water reflection locked inside the hauz basin trapezoid
  float artReflAmt = poolMask * uReflectionMix;
  if (artReflAmt > 0.01 && (uHasArtOut > 0.5 || uHasArtIn > 0.5)) {
    vec2 artUv = vec2(
      (paraUv.x - poolCenterX) / max(0.08, halfW * 1.45) + 0.5 + waterDisp * 4.5,
      1.0 - yNorm + waterDisp * 3.0
    );
    if (artUv.x > 0.0 && artUv.x < 1.0 && artUv.y > 0.0 && artUv.y < 1.0) {
      float edgeFade = smoothstep(0.0, 0.16, artUv.x) * smoothstep(1.0, 0.84, artUv.x)
                     * smoothstep(0.0, 0.16, artUv.y) * smoothstep(1.0, 0.80, artUv.y);
      vec3 artOut = uHasArtOut > 0.5 ? texture2D(uArtOutTex, artUv).rgb : col;
      vec3 artIn = uHasArtIn > 0.5 ? texture2D(uArtInTex, artUv).rgb : artOut;
      vec3 reflectedArt = mix(artOut, artIn, uSwapProgress);
      col = mix(col, reflectedArt * vec3(0.76, 0.84, 1.02), edgeFade * artReflAmt * 0.68);
    }
  }

  // Organic warm brass diya & lantern flicker (never strobing — smooth low-frequency harmonics!)
  float flicker = 0.92
    + 0.055 * sin(uTime * 3.7 + 0.4)
    + 0.025 * sin(uTime * 7.3 + 1.9);
  float emberDim = 1.0 - uEmberMix * 0.58 * (1.0 - smoothstep(0.50, 0.92, uSwapProgress));
  float warmMask = smoothstep(0.04, 0.34, col.r - col.b);
  float lampFactor = uLampIntensity * flicker * (1.0 + uLampSwell * 0.45 + uBass * 0.08) * emberDim;
  col += col * warmMask * (lampFactor - 0.85) * 0.62;

  // Dynamic atmospheric color grading & Z-depth mist
  vec3 coolGrade = mix(vec3(1.0), uSkyTint, 0.42);
  col *= coolGrade;
  col.r *= (1.0 + uGradeWarmth * 0.14);
  col.b *= (1.0 - uGradeWarmth * 0.12);

  // Subtle moonlight shadow-depth shaping + atmospheric perspective haze
  float hazeFactor = smoothstep(0.28, 0.96, depth) * uHazeDensity * 0.58;
  col = mix(col, uHorizonTint * (0.65 + 0.35 * uMoonStrength), hazeFactor);

  // Subtle volumetric moonlight shafts ONLY from the upper-right jaali bays (zero dark bars in sky!)
  if (uHasJaali > 0.5 && uMehfilMix < 0.95) {
    float skew = (uShadowShift - 0.5) * 0.06;
    // Narrow slanted volumetric beam anchored at right jaali colonnade
    float beamCenter = 0.94 - (0.68 - vUv.y) * 0.62 + skew;
    float beamMask = smoothstep(0.26, 0.0, abs(vUv.x - beamCenter))
                   * smoothstep(0.14, 0.38, vUv.y)
                   * smoothstep(0.86, 0.60, vUv.y)
                   * smoothstep(0.45, 0.78, vUv.x);
    vec2 jUv = vec2(vUv.x * 1.4 + vUv.y * 0.55, vUv.y * 1.6 - vUv.x * 0.45);
    float jHole = texture2D(uJaaliTex, fract(jUv)).r;
    float softShaft = (0.35 + 0.65 * jHole) * beamMask;
    float cyA = (vUv.y - 0.50) / 0.17;
    float cxA = (vUv.x - 0.50) / 0.24;
    float centerAtten = 1.0 - 0.72 * exp(-(cyA * cyA) - (cxA * cxA));
    float shaftAlpha = softShaft * centerAtten * uMoonStrength * (0.048 + uCloudPart * 0.11);
    col += vec3(0.62, 0.76, 0.98) * shaftAlpha * (1.0 - uMehfilMix);
  }

  // Secret MEHFIL Moonlit Lake City reveal — mask in PLATE space (mUv) so piers/palace/sill never wobble
  if (uMehfilMix > 0.005 && uHasMehfil > 0.5) {
    vec2 mUv = coverUv(vUv, uResolution, uMehfilSize, 1.04 + (1.0 - uMehfilMix) * 0.08);
    float lakeTop = mix(0.368, 0.412, smoothstep(0.56, 0.62, mUv.x));
    float lakeMask = smoothstep(lakeTop + 0.012, lakeTop - 0.018, mUv.y)
                   * smoothstep(0.114, 0.132, mUv.y)
                   * smoothstep(0.138, 0.158, mUv.x)
                   * smoothstep(0.864, 0.844, mUv.x);
    mUv.x += (sin(mUv.y * 230.0 - uTime * 1.10) * 0.00046 + sin(mUv.y * 390.0 + uTime * 0.82 + mUv.x * 26.0) * 0.00028) * lakeMask;
    mUv.y += cos(mUv.x * 78.0 + uTime * 0.72 + mUv.y * 120.0) * 0.00024 * lakeMask;
    vec3 mehfilCol = texture2D(uMehfilTex, clamp(mUv, 0.002, 0.998)).rgb;
    float lakeShimmer = 0.97 + 0.04 * sin(uTime * 1.45 + mUv.y * 110.0) * lakeMask;
    col = mix(col, mehfilCol * lakeShimmer, uMehfilMix);
  }

  // Water specular shimmer on pool rain ripples
  if (poolMask > 0.01 && abs(rippleDrop) > 0.01) {
    col += vec3(0.42, 0.56, 0.78) * abs(rippleDrop) * poolMask * 0.26;
  }

  // Monsoon rain streaks across courtyard
  float rainAmt = monsoonStreaks(vUv, uTime, uRain * (1.0 - uMehfilMix * 0.55));
  col += vec3(0.72, 0.82, 0.96) * rainAmt * 0.78;

  // Suspended golden dust motes & rising embers
  col += dustAndEmbers(vUv, uTime, 0.24 * (0.4 + 0.6 * uMoonStrength), uEmberMix);

  // Subtle floating foreground flower petal during THE MOMENT rare event
  if (uPetalProgress > 0.005 && uPetalProgress < 0.995) {
    vec2 pCenter = vec2(
      mix(-0.08, 1.08, uPetalProgress),
      0.66 - sin(uPetalProgress * 3.14159) * 0.14 - uPetalProgress * 0.22
    );
    vec2 pd = (vUv - pCenter) * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
    float ang = uPetalProgress * 4.2;
    mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
    pd = rot * pd;
    float petalDist = length(pd * vec2(1.0, 1.75));
    float petalMask = smoothstep(0.022, 0.007, petalDist);
    vec3 petalCol = mix(vec3(0.55, 0.14, 0.18), vec3(0.86, 0.44, 0.34), smoothstep(-0.01, 0.01, pd.y));
    col = mix(col, petalCol, petalMask * 0.82);
  }

  // Very subtle outer silk accents + sweeping sheer maroon velvet drape on THE CURTAIN
  vec4 leftDrape = evalSilkCurtain(vUv, 0.032 - (uCurtainBreeze * 0.004), -1.0, uTime, uCurtainBreeze, 0.14);
  vec4 rightDrape = evalSilkCurtain(vUv, 0.968 + (uCurtainBreeze * 0.004), 1.0, uTime + 1.7, uCurtainBreeze, 0.12);
  col = mix(col, leftDrape.rgb, leftDrape.a * (1.0 - uMehfilMix) * 0.45);
  col = mix(col, rightDrape.rgb, rightDrape.a * (1.0 - uMehfilMix) * 0.45);

  if (uCurtainSweep > 0.01) {
    float p = clamp(uCurtainSweep, 0.0, 1.0);
    float sweepX = uCurtainDir > 0.0
      ? mix(-0.35, 1.35, p)
      : mix(1.35, -0.35, p);
    // Smooth wide translucent silk panel crossing camera without hard glowing edges
    vec4 sweepCloth = evalSilkCurtain(vUv, sweepX, -uCurtainDir, uTime * 1.1, 0.95, 0.24);
    float curtainCover = sin(p * 3.14159);
    float distLead = abs(vUv.x - sweepX);
    float wave = sin(vUv.y * 5.2 + uTime * 0.9 + distLead * 18.0) * 0.5 + 0.5;
    float clothBody = smoothstep(0.62, 0.10, distLead) * curtainCover;
    vec3 velvet = mix(vec3(0.11, 0.024, 0.038), vec3(0.26, 0.060, 0.082), wave * 0.55);
    col = mix(col, mix(velvet, sweepCloth.rgb, 0.45), clothBody * 0.86);
  }

  // THE JHAROKHA: carved cusped stone window frame, colonnettes, balustrade sill & warm oil-lamp rim glow
  if (uJharokhaFrame > 0.01) {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    float jScale = mix(1.48, 1.0, smoothstep(0.0, 0.85, uJharokhaFrame));
    vec2 jp = vec2((vUv.x - 0.5) * aspect, vUv.y - 0.5);
    float frameHalfW = min(0.46 * aspect, 0.42 * aspect) * jScale;
    float sillY = -0.35 * jScale;
    float springY = 0.08 * jScale;
    float archH = 0.30 * jScale;
    float dJ = mughalCuspedArchDist(jp, frameHalfW, springY, archH, sillY, 7.0, 1.0);
    float frameMask = smoothstep(-0.008, 0.018, dJ);
    // Subtle stone carving depth gradient & recessed arch shadow
    float innerLip = exp(-abs(dJ) * 95.0);
    float stoneGrain = fbm(vUv * vec2(26.0, 22.0));
    vec3 carvedStone = mix(vec3(0.036, 0.026, 0.024), vec3(0.082, 0.056, 0.044), stoneGrain * 0.65);
    // Projecting carved sill moulding highlight band
    float sillLip = smoothstep(0.018, 0.0, abs(jp.y - sillY)) * step(abs(jp.x), frameHalfW + 0.06);
    // Subtle colonnette flutes along outer piers
    float flute = smoothstep(0.01, 0.14, dJ) * step(jp.y, springY) * step(sillY, jp.y);
    carvedStone += vec3(0.032, 0.023, 0.018) * (0.5 + 0.5 * sin(abs(jp.x) * 95.0)) * flute;
    // Faint warm oil-lamp rim glow kissing the scalloped arch cusps & sill edge
    float warmRim = (innerLip * 0.72 + sillLip * 0.55) * (0.55 + 0.45 * flicker);
    float cornerDiyas = (
      exp(-dot(jp - vec2(-frameHalfW * 0.78, sillY + 0.018), jp - vec2(-frameHalfW * 0.78, sillY + 0.018)) * 180.0) +
      exp(-dot(jp - vec2(frameHalfW * 0.78, sillY + 0.018), jp - vec2(frameHalfW * 0.78, sillY + 0.018)) * 180.0)
    ) * 0.24 * flicker;
    col = mix(col, carvedStone, frameMask * uJharokhaFrame * 0.90);
    col += vec3(0.88, 0.54, 0.24) * (warmRim * 0.16 + cornerDiyas) * uJharokhaFrame;
  }

  // THE PASSAGE: sculpted expanding cusped Mughal archway pushing toward the viewer (full-height portal, no floating sill)
  if (uPassageDark > 0.01) {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 pp = vec2((vUv.x - 0.5) * aspect, vUv.y - 0.48);
    float prog = clamp(uPassageProgress, 0.0, 1.0);
    // Early half closes stone archway inward; midpoint crosses threshold; reveal expands past camera
    float apertureScale = prog < 0.50
      ? mix(2.05, 0.42, smoothstep(0.05, 0.48, prog))
      : mix(0.42, 2.45, pow(max(0.0001, smoothstep(0.50, 0.96, prog)), 1.32));
    float dArch = mughalCuspedArchDist(
      pp,
      0.34 * aspect * apertureScale,
      0.06 * apertureScale,
      0.34 * apertureScale,
      -2.0,
      7.0,
      0.0
    );
    float stoneWall = smoothstep(-0.012, 0.028, dArch);
    float rimBevel = exp(-abs(dArch) * 82.0);
    float stoneTex = fbm(vUv * 18.0 + vec2(0.0, prog * 0.6));
    vec3 passageStone = mix(vec3(0.016, 0.018, 0.030), vec3(0.058, 0.042, 0.036), stoneTex * 0.72);
    float crossThreshold = smoothstep(0.38, 0.50, prog) * (1.0 - smoothstep(0.50, 0.64, prog));
    float veilAlpha = clamp(uPassageDark * (stoneWall * 0.92 + crossThreshold * 0.50), 0.0, 0.94);
    col = mix(col, passageStone, veilAlpha);
    // Moonlight & faint torch rim catching scalloped carved arch cusps as camera passes through
    col += vec3(0.68, 0.56, 0.40) * rimBevel * uPassageDark * 0.22 * (1.0 - crossThreshold * 0.45);
  }

  // THE MANUSCRIPT: fibrous deckle-edged translucent parchment grain + soft radial sepia-ink bleed
  if (uManuscriptVeil > 0.01) {
    float fiberH = fbm(vUv * vec2(22.0, 145.0));
    float fiberV = fbm(vUv * vec2(150.0, 26.0) + 4.3);
    float fineRag = noise(vUv * 92.0);
    float paperGrain = fiberH * 0.40 + fiberV * 0.32 + fineRag * 0.28;
    // Deckle-edged organic border vignette warped by low-frequency noise
    vec2 dv = (vUv - 0.5) * 2.0;
    float edgeNoise = (fbm(vUv * 9.5 + 1.7) - 0.5) * 0.22;
    float deckle = smoothstep(0.52, 1.08, max(abs(dv.x), abs(dv.y)) + edgeNoise);
    // Soft radial sepia-ink bleed pooling organically from off-center margins
    float bleedA = exp(-dot(vUv - vec2(0.18, 0.76), vUv - vec2(0.18, 0.76)) * 5.2);
    float bleedB = exp(-dot(vUv - vec2(0.84, 0.22), vUv - vec2(0.84, 0.22)) * 4.6);
    float inkBleed = clamp((bleedA + bleedB) * (0.45 + 0.55 * fbm(vUv * 12.0)), 0.0, 1.0);
    vec3 parchment = mix(vec3(0.76, 0.65, 0.48), vec3(0.52, 0.38, 0.24), deckle * 0.55 + inkBleed * 0.52);
    parchment *= (0.84 + 0.32 * paperGrain);
    col = mix(col, parchment, uManuscriptVeil * (0.20 + deckle * 0.14 + inkBleed * 0.10));
  }

  // Exposure & balanced cinematic vignette keeping carved sandstone & jaali richly visible
  col *= uExposure * 1.18;
  vec2 vigUv = vUv - 0.5;
  float vig = 1.0 - dot(vigUv, vigUv) * (0.72 + uVignette * 0.65 + uShadowDepth * 0.18);
  col *= clamp(vig, 0.36, 1.0);

  // Subtle anti-banding film grain
  float fg = (hash21(vUv * uResolution + fract(uTime) * 61.0) - 0.5) * 0.016;
  col = clamp(col + fg, 0.0, 1.0);

  gl_FragColor = vec4(col, 1.0);
}
`;

export interface DaastaanCanvasProps {
  quality: DaastaanQualityTier;
  isPortrait: boolean;
  stateRef: React.MutableRefObject<DaastaanCanvasUniformState>;
  onWebGLFailed: () => void;
}

function loadTexImage(
  url: string,
  tex: Texture,
  onLoaded?: (w: number, h: number) => void,
  onError?: () => void
): () => void {
  let cancelled = false;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => {
    if (cancelled) return;
    try {
      tex.image = img;
      tex.needsUpdate = true;
      onLoaded?.(img.naturalWidth || 1, img.naturalHeight || 1);
    } catch {
      onError?.();
    }
  };
  img.onerror = () => {
    if (!cancelled) onError?.();
  };
  img.src = url;
  return () => {
    cancelled = true;
  };
}

export const DaastaanCanvas = React.memo(function DaastaanCanvas({
  quality,
  isPortrait,
  stateRef,
  onWebGLFailed,
}: DaastaanCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const portraitRef = useRef(isPortrait);
  portraitRef.current = isPortrait;
  const qualityRef = useRef(quality);
  qualityRef.current = quality;
  const [contextEpoch, setContextEpoch] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof window === 'undefined' || qualityRef.current === 'fallback') return;

    let renderer: Renderer;
    try {
      renderer = new Renderer({
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'default',
        dpr: Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.5 : 1.15),
      });
    } catch {
      onWebGLFailed();
      return;
    }

    const gl = renderer.gl;
    gl.canvas.className = 'w-full h-full block';
    gl.canvas.style.cssText = 'width:100%;height:100%;display:block;';
    gl.canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(gl.canvas);

    const blankPixel = new Uint8Array([8, 12, 22, 255]);
    const makeTex = () =>
      new Texture(gl, {
        image: blankPixel,
        width: 1,
        height: 1,
        minFilter: gl.LINEAR,
        magFilter: gl.LINEAR,
        wrapS: gl.CLAMP_TO_EDGE,
        wrapT: gl.CLAMP_TO_EDGE,
        generateMipmaps: false,
      });

    const colorTex = makeTex();
    const depthTex = makeTex();
    const jaaliTex = new Texture(gl, {
      image: blankPixel,
      width: 1,
      height: 1,
      minFilter: gl.LINEAR,
      magFilter: gl.LINEAR,
      wrapS: gl.REPEAT,
      wrapT: gl.REPEAT,
      generateMipmaps: false,
    });
    const mehfilTex = makeTex();
    const artOutTex = makeTex();
    const artInTex = makeTex();

    const uniforms: Record<string, { value: number | number[] | Texture }> = {
      uColorTex: { value: colorTex },
      uDepthTex: { value: depthTex },
      uJaaliTex: { value: jaaliTex },
      uMehfilTex: { value: mehfilTex },
      uArtOutTex: { value: artOutTex },
      uArtInTex: { value: artInTex },
      uResolution: { value: [host.clientWidth || 1280, host.clientHeight || 720] },
      uPlateSize: { value: [1440, 810] },
      uMehfilSize: { value: [1440, 810] },
      uHasColor: { value: 0 },
      uHasDepth: { value: 0 },
      uHasJaali: { value: 0 },
      uHasMehfil: { value: 0 },
      uHasArtOut: { value: 0 },
      uHasArtIn: { value: 0 },
      uIsPortrait: { value: isPortrait ? 1 : 0 },
      uQuality: { value: quality === 'high' ? 1 : quality === 'medium' ? 0.5 : 0 },
      uTime: { value: 0 },
      uCamPan: { value: [0, 0] },
      uCamZoom: { value: 1.05 },
      uParallax: { value: 0.018 },
      uVignette: { value: 0.46 },
      uSkyTint: { value: [0.8, 0.88, 1.05] },
      uHorizonTint: { value: [0.18, 0.26, 0.42] },
      uGradeWarmth: { value: -0.18 },
      uMoonStrength: { value: 1.05 },
      uLampIntensity: { value: 0.92 },
      uRain: { value: 0 },
      uWaterMotion: { value: 0.42 },
      uHazeDensity: { value: 0.34 },
      uCurtainBreeze: { value: 0.35 },
      uShadowDepth: { value: 0.62 },
      uExposure: { value: 1.04 },
      uCurtainSweep: { value: 0 },
      uCurtainDir: { value: 1 },
      uPassageDark: { value: 0 },
      uPassageProgress: { value: 0 },
      uEmberMix: { value: 0 },
      uSwapProgress: { value: 0 },
      uJharokhaFrame: { value: 0 },
      uManuscriptVeil: { value: 0 },
      uReflectionMix: { value: 0 },
      uMehfilMix: { value: 0 },
      uCloudPart: { value: 0 },
      uLampSwell: { value: 0 },
      uShadowShift: { value: 0 },
      uPetalProgress: { value: 0 },
      uBass: { value: 0 },
    };

    const scene = new Transform();
    const geometry = new Triangle(gl);
    const program = new Program(gl, {
      vertex: VERT_SRC,
      fragment: FRAG_SRC,
      uniforms,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new Mesh(gl, { geometry, program });
    mesh.setParent(scene);

    // Bounded per-slot cancel refs & sequence tokens prevent unbounded growth & async overwrite races
    const slotCancels: Record<string, (() => void) | null> = {
      color: null,
      depth: null,
      jaali: null,
      mehfil: null,
      artOut: null,
      artIn: null,
    };
    const slotSeq: Record<string, number> = {
      color: 0,
      depth: 0,
      jaali: 0,
      mehfil: 0,
      artOut: 0,
      artIn: 0,
    };
    const loadSlot = (
      slot: keyof typeof slotCancels,
      url: string,
      tex: Texture,
      onLoaded?: (w: number, h: number) => void,
      onError?: () => void
    ) => {
      slotCancels[slot]?.();
      const seq = ++slotSeq[slot];
      slotCancels[slot] = loadTexImage(
        url,
        tex,
        (w, h) => {
          if (disposed || seq !== slotSeq[slot]) return;
          slotCancels[slot] = null;
          onLoaded?.(w, h);
        },
        () => {
          if (disposed || seq !== slotSeq[slot]) return;
          slotCancels[slot] = null;
          onError?.();
        }
      );
    };

    const loadedPlateKind = { portrait: !portraitRef.current };
    let mehfilRequested = false;
    let lastArtOutUrl = '';
    let lastArtInUrl = '';
    let disposed = false;

    const loadPrimaryPlates = (portrait: boolean) => {
      loadedPlateKind.portrait = portrait;
      const colorUrl = portrait ? PORTRAIT_URL : HERO_URL;
      const depthUrl = portrait ? PORTRAIT_DEPTH_URL : DEPTH_URL;

      uniforms.uIsPortrait.value = portrait ? 1 : 0;
      loadSlot('color', colorUrl, colorTex, (w, h) => {
        uniforms.uPlateSize.value = [w, h];
        uniforms.uHasColor.value = 1;
      });
      loadSlot('depth', depthUrl, depthTex, () => {
        uniforms.uHasDepth.value = 1;
      });
    };

    loadPrimaryPlates(portraitRef.current);
    loadSlot('jaali', JAALI_URL, jaaliTex, () => {
      uniforms.uHasJaali.value = 1;
    });

    const handleResize = () => {
      const w = host.clientWidth || window.innerWidth || 1280;
      const h = host.clientHeight || window.innerHeight || 720;
      renderer.setSize(w, h);
      uniforms.uResolution.value = [w, h];
    };
    handleResize();
    window.addEventListener('resize', handleResize);

    // Hide canvas during context loss so CSS fallback stays seamless; rebuild entire GL pipeline on restore
    let contextLost = false;
    const onLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      gl.canvas.style.opacity = '0';
    };
    const onRestored = () => {
      if (disposed) return;
      contextLost = false;
      setContextEpoch((n) => n + 1);
    };
    gl.canvas.addEventListener('webglcontextlost', onLost);
    gl.canvas.addEventListener('webglcontextrestored', onRestored);

    let rafId = 0;
    let lastPausedFrameTime = 0;

    const tick = (nowMs: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);
      if (contextLost || document.hidden) return;

      const s = stateRef.current;

      // Throttle rendering to ~12 Hz when audio is paused & no active transition/MEHFIL
      const idlePaused =
        !s.isPlaying &&
        !s.transitionActive &&
        s.mehfilMix < 0.01 &&
        s.momentPetalProgress <= 0;
      if (idlePaused && nowMs - lastPausedFrameTime < 85) {
        return;
      }
      if (idlePaused) lastPausedFrameTime = nowMs;

      if (portraitRef.current !== loadedPlateKind.portrait) {
        loadPrimaryPlates(portraitRef.current);
      }

      if (s.useMehfilAsset && !mehfilRequested) {
        mehfilRequested = true;
        loadSlot('mehfil', MEHFIL_URL, mehfilTex, (w, h) => {
          uniforms.uMehfilSize.value = [w, h];
          uniforms.uHasMehfil.value = 1;
        });
      }

      // Sync album art textures lazily for live pool reflection
      if (s.outgoingArtUrl !== lastArtOutUrl) {
        lastArtOutUrl = s.outgoingArtUrl;
        if (lastArtOutUrl) {
          loadSlot(
            'artOut',
            lastArtOutUrl,
            artOutTex,
            () => { uniforms.uHasArtOut.value = 1; },
            () => { uniforms.uHasArtOut.value = 0; }
          );
        } else {
          slotCancels.artOut?.();
          slotCancels.artOut = null;
          slotSeq.artOut += 1;
          uniforms.uHasArtOut.value = 0;
        }
      }
      if (s.incomingArtUrl !== lastArtInUrl) {
        lastArtInUrl = s.incomingArtUrl;
        if (lastArtInUrl) {
          loadSlot(
            'artIn',
            lastArtInUrl,
            artInTex,
            () => { uniforms.uHasArtIn.value = 1; },
            () => { uniforms.uHasArtIn.value = 0; }
          );
        } else {
          slotCancels.artIn?.();
          slotCancels.artIn = null;
          slotSeq.artIn += 1;
          uniforms.uHasArtIn.value = 0;
        }
      }

      const atm = s.atmosphere;
      uniforms.uQuality.value =
        qualityRef.current === 'high' ? 1 : qualityRef.current === 'medium' ? 0.5 : 0;
      uniforms.uTime.value = s.timeSec;
      uniforms.uCamPan.value = [s.camera.panX, s.camera.panY];
      uniforms.uCamZoom.value = s.camera.zoom;
      uniforms.uParallax.value = s.camera.parallax;
      uniforms.uVignette.value = s.camera.vignette;

      uniforms.uSkyTint.value = [atm.skyTint[0], atm.skyTint[1], atm.skyTint[2]];
      uniforms.uHorizonTint.value = [atm.horizonTint[0], atm.horizonTint[1], atm.horizonTint[2]];
      uniforms.uGradeWarmth.value = atm.gradeWarmth;
      uniforms.uMoonStrength.value = atm.moonStrength;
      uniforms.uLampIntensity.value = atm.lampIntensity;
      uniforms.uRain.value = Math.max(
        atm.rainIntensity,
        s.transitionActive && s.transitionType === 'monsoon' ? s.handoverMask * 0.95 : 0
      );
      uniforms.uWaterMotion.value =
        atm.waterMotion +
        (s.transitionActive && s.transitionType === 'reflection' ? s.handoverMask * 1.15 : 0);
      uniforms.uHazeDensity.value = atm.hazeDensity;
      uniforms.uCurtainBreeze.value = atm.curtainBreeze;
      uniforms.uShadowDepth.value = atm.shadowDepth;
      uniforms.uExposure.value = atm.exposure;

      uniforms.uCurtainSweep.value =
        s.transitionActive && s.transitionType === 'curtain' ? s.sweepProgress : 0;
      uniforms.uCurtainDir.value = s.curtainDir < 0 ? -1 : 1;
      uniforms.uPassageDark.value =
        s.transitionActive && s.transitionType === 'passage' ? s.handoverMask : 0;
      uniforms.uPassageProgress.value =
        s.transitionActive && s.transitionType === 'passage' ? s.sweepProgress : 0;
      uniforms.uEmberMix.value =
        s.transitionActive && s.transitionType === 'embers' ? Math.max(s.handoverMask, s.movement * 0.72) : 0;
      uniforms.uJharokhaFrame.value =
        s.transitionActive && s.transitionType === 'jharokha' ? s.movement : 0;
      uniforms.uManuscriptVeil.value =
        s.transitionActive && s.transitionType === 'manuscript' ? s.handoverMask : 0;
      uniforms.uSwapProgress.value = s.swapProgress;
      uniforms.uReflectionMix.value = Math.max(
        s.instrumentalReflection,
        s.momentReflectionBoost * 0.85,
        s.transitionActive && s.transitionType === 'reflection' ? s.movement : 0
      );
      uniforms.uMehfilMix.value = s.mehfilMix;
      uniforms.uCloudPart.value = s.momentCloudPart;
      uniforms.uLampSwell.value = s.momentLampSwell;
      uniforms.uShadowShift.value = s.momentShadowShift;
      uniforms.uPetalProgress.value = s.momentPetalProgress;
      uniforms.uBass.value = s.bassEnergy;

      renderer.render({ scene });
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      Object.values(slotCancels).forEach((fn) => fn?.());
      window.removeEventListener('resize', handleResize);
      gl.canvas.removeEventListener('webglcontextlost', onLost);
      gl.canvas.removeEventListener('webglcontextrestored', onRestored);
      try {
        [colorTex, depthTex, jaaliTex, mehfilTex, artOutTex, artInTex].forEach((t) => {
          if (t.texture) gl.deleteTexture(t.texture);
        });
        if (program.program) gl.deleteProgram(program.program);
        geometry.remove();
        if (!contextLost) {
          gl.getExtension('WEBGL_lose_context')?.loseContext();
        }
      } catch {
        // Safe disposal
      }
      if (gl.canvas.parentElement === host) {
        host.removeChild(gl.canvas);
      }
    };
  }, [onWebGLFailed, contextEpoch]);

  return <div ref={hostRef} className="w-full h-full" style={{ width: '100%', height: '100%' }} />;
});

export default DaastaanCanvas;
