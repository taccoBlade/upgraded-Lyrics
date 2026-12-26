import { Geometry, Mesh, Program, Renderer, Texture } from 'ogl';
import type { Shot } from './direction';
import type { Sound } from './response';
import { createScree } from './scree';
import { createOptics } from './optics';

export function loadPlate(name: string) {
  const image = new Image();
  image.decoding = 'async';
  // esbuild resolves this finite glob to embedded data URLs in the private module.
  image.src = require(`./plates/${name}.webp`);
  return image;
}

// The two normalized heights are measured from the edges of each cutout.
// The alpine and city meshes have different relief and fracture profiles.
export const worlds = [
  { name: 'ladakh', edge: [.368, .494], sky: '#687f92', sun: '#ffcf9e', relief: 1 },
  { name: 'manhattan', edge: [.379, .388], sky: '#686675', sun: '#fa936b', relief: .15 },
  { name: 'summits', edge: [.366, .37], sky: '#915f52', sun: '#ffca80', relief: .97 },
  { name: 'frost', edge: [.36, .32], sky: '#63bac9', sun: '#fff0c9', relief: .56 },
  { name: 'eclipse', edge: [.338, .326], sky: '#0d192c', sun: '#ed885d', relief: .72 },
  { name: 'arcadia', edge: [.39, .40], sky: '#5d5783', sun: '#ed9cd4', relief: .24 },
  { name: 'emerald', edge: [.337, .39], sky: '#164445', sun: '#a8ebbb', relief: .84 },
];

export interface Camera {
  sound: Sound;
  pointer: number[];
  t: number;
  angle: number;
  scale: number;
  drift: number;
  gap: number;
}

export function camera(t: number, shot: Shot, hand: number, still: boolean, sound: Sound, pointer: number[]): Camera {
  const motion = still ? 0 : 1;
  const jitter = shot.shock * Math.sin(91 * t);
  return {
    t, sound, pointer,
    drift: motion,
    angle: hand * (motion * (.061 * Math.sin(t * .27) + .019 * Math.sin(t * .66))
      + shot.roll + jitter * .009 + shot.fracture*.135*Math.sin(t*.7)) + pointer[0]*pointer[2]*.047,
    scale: (1 + motion * .046 * Math.sin(t * .495) + .116 * shot.close + .014 * jitter
      + sound.body*.045 + shot.bass*.04) * (1 - .955 * shot.singularity ** 2),
    gap: .139 + motion * .019 * Math.cos(.68 * t) - .182 * shot.close - sound.body*.013,
  };
}

const vertex = `
precision highp float;
attribute vec2 uv;
attribute vec2 tile;
uniform vec4 view; // aspect, time, half gap, roll
uniform vec4 fx;   // lens scale, fracture, shock, drift
uniform vec4 range; // side, edge, relief, split at the clear sky
varying vec2 coord;
varying float rim;
float rand(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
void main(){
  float side=range.x;
  float t=view.y;
  coord=vec2(uv.x, side<0. ? uv.y*range.w : 1.-uv.y*range.w);
  float along=uv.x-.5;
  float fall=1.-range.w*uv.y/range.y;
  float ledge=clamp(fall,0.,1.);
  float rib=.5*sin(uv.x*36.+side*ledge*3.)+.26*cos(uv.x*70.-ledge*4.);
  float z=4.55-2.68*ledge+range.z*(.31*rib+.42*abs(along));
  vec2 film=vec2(along*max(1.74,view.x)*1.28,side*(view.z+fall*.65));
  // Reproject each ridge into camera space at its own elevation and distance.
  vec3 v=vec3(film*z,z);
  float cell=rand(floor((tile+side*8.)*vec2(.64,.44)));
  float fault=max(0.,fx.y)*abs(fx.y)*(1.-smoothstep(.06,.48,ledge))*(1.-smoothstep(.03,.21,abs(along)));
  fault*=smoothstep(.01,.074,fall+.06-.78*abs(along));
  fault*=smoothstep(.71,.99,cell);
  v.z-=fault*.51;
  v.xy+=fault*vec2((cell-.79)*.28,-side*(.027+.054*cell));
  if(fx.y<0.)v*=1.07;
  v.x+=fx.w*(.18*sin(.33*t+side*.56)-.029*cos(.54*t)*v.z);
  v.y+=fx.w*(.061*cos(.52*t+side)+side*.022*sin(.33*t)*v.x);
  v.z-=fx.w*(.18*cos(.47*t+side*.4)+.041*sin(.83*t)+.047*sin(.45*t)*v.x);
  v.xy*=fx.x;
  float c=cos(view.w),s=sin(view.w);
  v.xy=mat2(c,s,-s,c)*v.xy;
  v.xy+=vec2(.006*cos(t*78.),.005*sin(t*84.))*fx.z*v.z;
  rim=fault*(.6+cell*.75);
  gl_Position=vec4(v.x*2./view.x,-v.y*2.,v.z*.62-1.36,v.z);
}`;
const fragment = `
precision highp float;
uniform sampler2D plate;
uniform vec3 tint;
uniform vec4 fx;
varying vec2 coord;
varying float rim;
void main(){
  vec4 sampleColor=texture2D(plate,coord);
  if(sampleColor.a<.019 || (fx.y<0. && sampleColor.a<.96))discard;
  vec3 base=sampleColor.rgb;
  float l=dot(base,vec3(.23,.64,.13));
  base*=vec3(.91)+tint*.19;
  base+=tint*(.025+.066*l);
  base+=vec3(.31,.18,.087)*rim*(.09+fx.z*.63);
  if(fx.y<0.)base*=.42;
  gl_FragColor=vec4(base,sampleColor.a);
}`;

function geometry() {
  // No shared vertices across fault lines. Each triangular slab can lift free.
  const uvs: number[] = [], tiles: number[] = [];
  const nx=86, ny=32;
  const point=(x:number,y:number)=>{
    const m=Math.sin(x*171.61+y*3.32);
    uvs.push((x+(x===0||x===nx ? 0 : .39*m))/nx,
      (y+(y===0||y===ny ? 0 : .39*Math.cos(x*31.53-y*17.61)))/ny);
  };
  for (let y=0; y<ny; y++) for (let x=0; x<nx; x++) {
    point(x,y); point(x+1,y); point(x,y+1);
    point(x+1,y); point(x+1,y+1); point(x,y+1);
    for (let i=0; i<6; i++) tiles.push(x, y + (i<3 ? 0 : .5));
  }
  return {
    uv: { size: 2, data: new Float32Array(uvs) },
    tile: { size: 2, data: new Float32Array(tiles) },
  };
}

function surfaces(canvas: HTMLCanvasElement) {
  const renderer = new Renderer({ canvas, alpha: true, dpr: 1, antialias: false, webgl: 2 });
  const gl = renderer.gl;
  if (!gl) return null;
  const uniforms = {
    plate: { value: new Texture(gl, { flipY: false, minFilter: gl.LINEAR, generateMipmaps: false }) },
    view: { value: [1,0,0,0] }, fx: { value: [1,0,0,0] },
    range: { value: [1,0,0,.5] }, tint: { value: [1,1,1] },
  };
  const program = new Program(gl, { vertex, fragment, uniforms, transparent: true, cullFace: false });
  program.setBlendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  if (!gl.getProgramParameter(program.program,gl.LINK_STATUS)) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  const grid = new Geometry(gl, geometry());
  const scene = new Mesh(gl, { geometry: grid, program, frustumCulled: false });
  const optics = createOptics(gl);
  const debris = gl.renderer.isWebgl2 ? createScree(gl, uniforms.plate.value) : null;
  const sky = loadPlate('sky');
  gl.clearColor(0,0,0,0);

  return {
    paint(image: HTMLImageElement, index: number, hue: number[], cam: Camera, shot: Shot, w: number, h: number) {
      if (canvas.width !== w || canvas.height !== h) renderer.setSize(w,h);
      const world = worlds[index];
      const target = optics.target;
      if (target.width!==w || target.height!==h) target.setSize(w,h);
      uniforms.plate.value.image = image;
      uniforms.view.value = [w/h,cam.t,cam.gap,cam.angle];
      uniforms.fx.value = [cam.scale,shot.fracture,shot.shock,cam.drift];
      uniforms.tint.value = hue;
      const split = index === 0 ? .434 : .5;
      for (const side of [-1,1]) {
        uniforms.range.value = [side, world.edge[side<0 ? 0 : 1], world.relief,side<0 ? split : 1-split];
        renderer.render({ scene, target, clear: side < 0 });
        if (shot.fracture>.01) {
          // Exposed strata behind detached pieces stay in the rock's shadow.
          uniforms.fx.value[1] = -1;
          renderer.render({ scene, target, clear: false });
          uniforms.fx.value[1] = shot.fracture;
        }
      }
      if (debris) {
        renderer.render({ scene:debris.set(cam,shot,w/h,hue), target, clear:false });
      }
      const horizon=[1,3,5].map(i => parseInt(world.sky.slice(i,i+2),16)/255);
      renderer.render({ scene:optics.set(sky,hue,horizon,cam,shot,w/h) });
    },
    dispose() {
      debris?.dispose();
      optics.dispose();
      gl.deleteTexture(uniforms.plate.value.texture);
      grid.remove();
      program.remove();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

export function createTerrain(host: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  host.appendChild(canvas);
  let gpu: ReturnType<typeof surfaces> = null;
  try { gpu = surfaces(canvas); } catch { /* Use the same horizons on WebViews without WebGL. */ }
  const fallback = document.createElement('canvas');
  fallback.style.cssText = canvas.style.cssText;
  const images = new Map<number, HTMLImageElement>();
  const preload = (index: number) => {
    if (!images.has(index)) {
      const image = loadPlate(worlds[index].name);
      images.set(index,image);
    }
    return images.get(index)!;
  };
  let lost = !gpu;
  const enterFallback = () => {
    lost = true;
    canvas.hidden = true;
    host.appendChild(fallback);
  };
  if (lost) enterFallback();
  canvas.addEventListener('webglcontextlost', enterFallback);
  let previous = '';
  return {
    preload,
    draw(index: number, accent: string, cam: Camera, shot: Shot, w: number, h: number) {
      let image = preload(index);
      if (!image.naturalWidth) { index = 0; image = preload(index); }
      const world = worlds[index];
      const key = index + accent;
      if (previous !== key) {
        host.style.background = 'radial-gradient(ellipse at 6% 51%, '+world.sun+'99, transparent 51%),'
          +'linear-gradient(164deg,'+world.sky+' 24%, '+accent+'66 93%),'+world.sky;
        previous = key;
      }
      if (!image.naturalWidth) return;
      const roll = Math.abs(Math.sin(shot.roll));
      const overscan = Math.max(1,Math.abs(Math.cos(shot.roll))+roll*w/h);
      cam={...cam,scale:cam.scale*overscan};
      if (gpu && !lost) {
        const hue = [1,3,5].map(i => parseInt(accent.slice(i,i+2),16)/255);
        gpu.paint(image,index,hue,cam,shot,w,h);
        // OGL sets inline pixel sizes when resizing the framebuffer.
        if (canvas.style.width !== '100%') canvas.style.width = canvas.style.height = '100%';
        return;
      }
      const ctx = fallback.getContext('2d');
      if (!ctx) return;
      host.style.opacity=String(1-shot.singularity);
      if (fallback.width !== w || fallback.height !== h) { fallback.width=w; fallback.height=h; }
      ctx.clearRect(0,0,w,h);
      ctx.save();
      ctx.translate(w/2,h/2);
      ctx.rotate(cam.angle);
      ctx.scale(cam.scale,cam.scale);
      const width = Math.max(w,h*1.57)*1.22;
      for (const side of [-1,1]) {
        const split=index===0 ? .43 : .5;
        const fraction=side<0?split:1-split;
        const height = h*.574*fraction/world.edge[side<0 ? 0 : 1];
        const y = side*h*(cam.gap+.574);
        const x = -width/2+cam.drift*h*.021*Math.sin(.33*cam.t+side);
        ctx.drawImage(image,0,side<0 ? 0 : image.height*split,image.width,image.height*fraction,
          x,side<0 ? y : y-height,width,height);
      }
      ctx.restore();
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', enterFallback);
      gpu?.dispose();
      canvas.remove();
      fallback.remove();
      images.clear();
    },
  };
}

