import { Mesh, Program, RenderTarget, Texture, Triangle, type OGLRenderingContext } from 'ogl';
import type { Camera } from './terrain';
import type { Shot } from './direction';

const vertex = `
precision highp float;
attribute vec2 position;
varying vec2 uv;
void main() {
  uv=position*.5+.5;
  gl_Position=vec4(position,0.,1.);
}`;

// Work in screen heights so the pressure front and gravity well are circular
// on both portrait phones and ultrawide monitors.
const fragment = `
precision highp float;
varying vec2 uv;
uniform sampler2D film;
uniform sampler2D clouds;
uniform vec4 lens;   // aspect, time, bank, drift
uniform vec4 light;  // bass, treble, shock, ambient
uniform vec4 fx;     // eclipse, approaching impact, recoil, reverse
uniform vec3 tint;
uniform vec3 horizon;
float sat(float v){return clamp(v,0.,1.);}
float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
mat2 rotate(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
void main(){
  vec2 screen=vec2(lens.x,1.);
  vec2 p=(uv-.5)*screen;
  float d=length(p)+.0001;
  float t=lens.y;
  float iris=fx.x;
  float radius=(.126-.109*pow(iris,5.))*min(1.,lens.x);
  float well=smoothstep(.01,.66,iris);
  float front=max(0.,1.-abs(d-fx.z)*6.3);
  float wave=front*front*light.z;
  vec2 q=p*(1.-wave*.078);
  if(iris>.001) {
    float bend=radius*radius/(d*d+.0006);
    q=rotate(iris*(.26+1.3*min(2.,bend)))*q*(1.-well*min(1.99,bend));
    q*=1.+iris*iris*2.8*d;
  }
  vec2 point=q/screen+.5;
  vec2 sky=rotate(-lens.z*.48)*q/vec2(max(1.92,lens.x*1.11),1.04)+.5;
  sky+=lens.w*vec2(.027*sin(.137*t),.038*cos(.21*t));
  vec3 cloud=texture2D(clouds,1.-abs(mod(sky,2.)-1.)).rgb;
  float daylight=sat(.5+.9*(horizon.b-horizon.r));
  vec3 air=cloud*(vec3(.67,.7,.73)+.45*horizon)+.09*tint;
  air=mix(air,air.bgr*.62+horizon*.24,daylight*.18);
  vec2 bounds=min(point,1.-point);
  float coverage=smoothstep(-.001,.074,min(bounds.x,bounds.y));
  vec4 world=texture2D(film,point)*mix(1.,coverage,smoothstep(.001,.11,iris));
  vec3 color=world.rgb+(1.-world.a)*air;
  float sun=length((q+vec2(lens.x*.467,-.051))*vec2(.76,1.28));
  vec3 gold=vec3(1.,.59,.27);
  color+=gold*(.053+.16*light.y+.087*light.x)/(.26+sun*5.);
  color+=tint*(.028*light.w+.08*wave);
  color+=vec3(1.,.8,.52)*pow(sat(1.-sun*.94),5.)*(.27+.14*light.w);
  color*=1.-.18*smoothstep(.25,.74,length(uv-.5));
  color=mix(vec3(.032,.043,.066),color,smoothstep(-.1,.22,d+.12));
  color=(color-.22)*1.098+.206;
  color+=gold*fx.y*exp(-d*5.)*(.15+light.z*.36);
  if(iris>.001) {
    // The horizon wraps around the dark pupil, with a hot asymmetric rim.
    float a=atan(p.y,p.x);
    float border=abs(d-radius);
    float gate=1.-smoothstep(.23,.99,iris);
    color*=mix(1.,gate*(.38+.62*(1.-smoothstep(.035,.3,d))),well);
    color*=mix(1.,smoothstep(radius-.003,radius+.002,d),well);
    vec2 disk=rotate(.32+.69*iris)*p;
    float h=abs(disk.y+.11*disk.x*disk.x*sin(9.*iris));
    float thread=sin(115.*a+89.*d-19.*iris)*.17+.7+.26*sin(7.*a+8.*iris);
    float rim=(.0028/(border+.0019)+.46*exp(-border*62.))*thread;
    float sheet=(.002/(h+.003)+.31*exp(-h*36.))*exp(-d*5.)*smoothstep(radius*.8,radius*1.58,d);
    color+=well*mix(vec3(1.,.55,.24),vec3(.17,1.,.66),fx.w)*(rim+sheet);
    color+=vec3(1.,.89,.66)*well*.49*exp(-border*650.);
  }
  color+=(hash(gl_FragCoord.xy+floor(t*24.))-.5)*.021;
  gl_FragColor=vec4(max(vec3(0.),color),1.);
}`;

export function createOptics(gl: OGLRenderingContext) {
  const target=new RenderTarget(gl,{width:2,height:2,depth:true});
  const clouds=new Texture(gl,{generateMipmaps:false,minFilter:gl.LINEAR});
  const uniforms={
    film:{value:target.texture}, clouds:{value:clouds}, lens:{value:[1,0,0,1]},
    light:{value:[0,0,0,0]}, fx:{value:[0,0,0,0]}, tint:{value:[1,1,1]}, horizon:{value:[1,1,1]},
  };
  const geometry=new Triangle(gl);
  const program=new Program(gl,{vertex,fragment,uniforms,depthTest:false,depthWrite:false});
  const scene=new Mesh(gl,{program,geometry,frustumCulled:false});
  return {
    target,
    set(sky:HTMLImageElement,hue:number[],horizon:number[],cam:Camera,s:Shot,aspect:number) {
      if (sky.naturalWidth) clouds.image=sky;
      const pulse=s.d<.777 ? s.d-.684 : s.d-.823;
      uniforms.lens.value=[aspect,cam.t,cam.angle,cam.drift];
      uniforms.light.value=[s.bass,cam.sound.air,s.shock,cam.sound.body];
      uniforms.fx.value=[s.singularity,s.fracture,Math.max(pulse*15,0),Math.min(1,s.r*4)];
      uniforms.tint.value=hue;
      uniforms.horizon.value=horizon;
      return scene;
    },
    dispose(){
      gl.deleteTexture(target.texture.texture);
      gl.deleteTexture(clouds.texture);
      gl.deleteRenderbuffer(target.depthBuffer);
      gl.deleteFramebuffer(target.buffer);
      geometry.remove();
      program.remove();
    },
  };
}
