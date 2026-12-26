import { Geometry, Mesh, Program, type Texture, type OGLRenderingContext } from 'ogl';
import type { Camera } from './terrain';
import type { Shot } from './direction';

// One draw for the entire field. Each stone has a chipped crown, asymmetric
// bedding planes, a keel, and its own trajectory through camera space.
function field() {
  let sequence = 734;
  const rnd = () => (sequence = Math.imul(sequence, 16807) >>> 0) / 4294967296;
  const position: number[] = [], seed: number[] = [];
  for (let i=0; i<310; i++) {
    const id = [rnd(), rnd(), rnd(), i<14 ? .8+.2*rnd() : i<86 ? .37+.42*rnd() : .35*rnd()];
    const n = 5 + Math.floor(rnd()*4);
    const thickness = .34 + rnd()*.54;
    const ring = (elev: number) => Array.from({length:n}, (_,k) => {
      const a = (k + rnd()*.35)*Math.PI*2/n;
      const r = .61+rnd()*.4;
      return [Math.cos(a)*r + .18*elev, Math.sin(a)*r*.73, (elev+rnd()*.42)*thickness];
    });
    const a=ring(-.58), b=ring(.39);
    const crown=[.23,-.13,thickness*1.05], keel=[-.29,.18,-thickness*.74];
    for (let k=0; k<n; k++) {
      const j=(k+1)%n;
      for (const p of [a[k],a[j],b[j], a[k],b[j],b[k], b[k],b[j],crown, a[j],a[k],keel]) {
        position.push(...p);
        seed.push(...id);
      }
    }
  }
  return {
    position: { size:3, data:new Float32Array(position) },
    seed: { size:4, data:new Float32Array(seed) },
  };
}

const vertex = `#version 300 es
precision highp float;
in vec3 position;
in vec4 seed;
uniform vec4 camera; // aspect, media clock, bank, zoom
uniform vec4 motion; // gap, fracture, strike, lift
uniform vec4 rhythm; // sustained low end, wave radius and strength, drift
uniform vec3 pointer;
out vec3 p;
out vec3 local;
out float depth;
out float glow;
mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
void main() {
  float t=camera.y, side=seed.z<.5?-1.:1., f=motion.y;
  float u=fract(seed.x+t*(.016+.023*seed.z));
  float z=1.-u;
  float nearRock=pow(seed.w,3.);
  float distanceZ=1.7+4.1*z-nearRock*.32;
  float x=(seed.y-.5)*camera.x*1.55;
  float swirl=t*(.3+.25*seed.y)+seed.x*19.;
  float lift=.039*sin(swirl)*rhythm.w+.06*rhythm.x+.18*f*seed.x+.1*motion.w;
  float y=side*(motion.x-.042+seed.z*.078+seed.w*.094+seed.y*.025-lift);
  if(seed.w>.8){
    x=sign(seed.y-.5)*camera.x*(.22+.24*abs(seed.y-.5)+.087*sin(swirl));
    y*=.756;
    distanceZ*=.69;
  }
  vec2 pos=vec2(x+cos(swirl)*.049*rhythm.w,y);
  float d=length(pos);
  float wave=rhythm.z*exp(-90.*pow(abs(d-rhythm.y*1.1),2.));
  pos+=normalize(pos+vec2(.001))*(wave*.063+motion.z*.048);
  pos=rot(camera.z+side*.14*f)*pos;
  pos*=camera.w*(3.1/distanceZ+.14+f*.45);
  vec2 away=pos-pointer.xy*vec2(camera.x,1.);
  pos+=away*pointer.z*1.45*exp(-dot(away,away)*32.);
  // Keep the vocal line clear, then let pieces cross as it disintegrates.
  float safe=(1.-smoothstep(.28,.43,abs(pos.x)/camera.x))*(1.-smoothstep(.025,.14,abs(pos.y)));
  float radius=(.004+.065*nearRock)*(.56+.82*seed.z)*(1.+1.52*f+.74*wave+.42*motion.w);
  radius*=smoothstep(0.,.13,u)*(1.-smoothstep(.88,1.,u))*(1.-safe*(1.-f));
  vec3 v=position;
  v.xy=rot(swirl+seed.x*9.+wave*.38)*v.xy;
  v.yz=rot(t*(seed.y-.36)*1.65+seed.z*27.+f*3.)*v.yz;
  v.xz=rot(seed.z*31.+t*.29)*v.xz;
  local=position;
  p=vec3(pos*distanceZ,distanceZ)+v*radius*camera.w;
  depth=z;
  glow=wave+.32*f+motion.z;
  gl_Position=vec4(p.x*2./camera.x,-2.*p.y,p.z*.7-1.6,p.z);
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 p;
in vec3 local;
in float depth;
in float glow;
uniform sampler2D stone;
uniform vec3 sun;
out vec4 outColor;
void main(){
  vec3 n=normalize(cross(dFdx(p),dFdy(p)));
  if(n.z>0.)n=-n;
  float lit=dot(n,normalize(vec3(-1.,-.28,.38)));
  vec2 grain=vec2(local.x+local.z*.76,local.y-local.z*.33);
  vec3 rock=texture(stone,vec2(.42,.89)+grain*vec2(.13,.056)).rgb;
  float edge=pow(1.-abs(n.z),3.);
  vec3 c=vec3(.044,.049,.06)+rock*(.22+.21*abs(n.y));
  c+=sun*(.16+rock.r*1.28)*max(0.,lit);
  c+=sun*edge*(.26+glow*.76)*smoothstep(-.3,.73,lit);
  outColor=vec4(mix(c,vec3(.29,.287,.29),depth*.46),1.);
}`;

export function createScree(gl: OGLRenderingContext, surface: Texture) {
  const uniforms = {
    camera:{value:[1,0,0,1]}, motion:{value:[0,0,0,0]}, rhythm:{value:[0,0,0,0]},
    pointer:{value:[0,0,0]}, stone:{value:surface}, sun:{value:[1,.74,.46]},
  };
  const program = new Program(gl,{vertex,fragment,uniforms,cullFace:false});
  const geometry = new Geometry(gl,field());
  const scene = new Mesh(gl,{program,geometry,frustumCulled:false});
  return {
    set(cam:Camera, shot:Shot, aspect:number, tone:number[]) {
      const a=cam.sound;
      uniforms.camera.value=[aspect,cam.t,cam.angle,cam.scale];
      uniforms.motion.value=[cam.gap,shot.fracture,shot.shock,shot.bass];
      uniforms.rhythm.value=[a.body,a.wave,a.strength,cam.drift];
      uniforms.pointer.value=cam.pointer;
      uniforms.sun.value=tone.map((v,i)=>v*.42+[.63,.43,.3][i]);
      return scene;
    },
    dispose(){geometry.remove();program.remove();},
  };
}
