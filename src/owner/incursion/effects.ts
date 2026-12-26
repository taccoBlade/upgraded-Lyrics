import { clamp, ease, type Shot } from './direction';
import { loadPlate, type Camera } from './terrain';

type Pen = CanvasRenderingContext2D;
const tau = Math.PI * 2;
const { sin, cos } = Math;
const seed = (n:number) => {const x=sin(n*782.74+17.1)*4315.817; return x-Math.floor(x);};
const particles = Array.from({length:580},(_,i)=>({
  x:seed(i*7)-.5, y:seed(i*7+1), z:seed(i*7+2), speed:.36+seed(i*7+3),
  size:seed(i*7+4)**4, angle:seed(i*7+5)*tau, side:i%2===0?1:-1,
}));

function light(ctx: Pen,x: number,y: number,r: number,color: string,gain: number,aspect=1) {
  if (gain<.004 || r<.1) return;
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(1,aspect);
  ctx.globalCompositeOperation='lighter';
  ctx.globalAlpha*=clamp(gain);
  const g=ctx.createRadialGradient(0,0,0,0,0,r);
  g.addColorStop(0,color);
  g.addColorStop(.18,color+'7c');
  g.addColorStop(.52,color+'21');
  g.addColorStop(1,color+'00');
  ctx.fillStyle=g;
  ctx.fillRect(-r,-r,2*r,2*r);
  ctx.restore();
}

function stroke(ctx: Pen,r: number,width: number,color: string,from=0,to=tau) {
  ctx.beginPath();
  ctx.arc(0,0,r,from,to);
  ctx.lineWidth=width;
  ctx.strokeStyle=color;
  ctx.stroke();
}

// Crop separate moving rings from one etched metal texture. No per-frame
// pixel readback, filters or full-screen canvases per ring.
function band(ctx:Pen,image:HTMLImageElement,r:number,inside:number,outside:number,angle:number) {
  if (!image.naturalWidth) {
    stroke(ctx,(inside+outside)*.5*r,(outside-inside)*r,'#d7ac65');
    return;
  }
  ctx.save();
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.arc(0,0,r*outside,0,tau);
  ctx.arc(0,0,r*inside,0,tau,true);
  ctx.clip('evenodd');
  ctx.drawImage(image,-r,-r,2*r,2*r);
  ctx.restore();
}

export function createEffects(notify:()=>void) {
  const silt=loadPlate('silt'), dial=loadPlate('orrery');
  silt.onload=dial.onload=notify;
  return {
    dispose(){silt.onload=dial.onload=null;},
    atmosphere(ctx:Pen,w:number,h:number,cam:Camera,shot:Shot,lean:boolean) {
      const {t,angle,sound:a}=cam;
      const {fracture,shock,bass,d,r}=shot;
      const size=Math.min(w,h);
      const shadow=ctx.createRadialGradient(0,0,size*.24,0,0,Math.hypot(w,h)*.58);
      shadow.addColorStop(0,'#08101808');
      shadow.addColorStop(.73,'#02071622');
      shadow.addColorStop(1,'#02040cdc');
      ctx.fillStyle=shadow;
      ctx.fillRect(-w*.5,-h*.5,w,h);
      ctx.save();
      ctx.rotate(angle);
      ctx.scale(cam.scale,cam.scale);
      const blast=ease(.697,.92,d)*(1-ease(.016,.63,r));
      const force=fracture*fracture;
      const lightness=.15+.42*a.air+.16*a.body;
      // Puffs stay pinned to the same footholds when the clock reverses.
      if(silt.naturalWidth)for(let i=0;i<(lean?15:32);i++){
        const b=particles[i], high=i>=10;
        const u=.5+.5*sin(t*.48*b.speed+b.angle);
        const x=b.x*w*(high?.24+.98*blast:1.22)+h*.088*(u-.5);
        const y=b.side*(cam.gap+.061+.19*Math.abs(x/w)+.082*b.y-bass*.056
          -(high?force*.089+blast*.093*(1-b.y):0))*h;
        const rad=size*(.125+.24*b.z+blast*.21)*(.86+.23*u);
        ctx.save();
        ctx.translate(x,y);
        ctx.rotate(.24*cos(t*.17+b.angle)+.31*b.x);
        ctx.globalAlpha=(high ? force*(.16+.27*b.z) : .094+.13*u+.075*a.body)*(1-shot.singularity);
        ctx.scale(1,b.side*(high?.83:.36));
        ctx.drawImage(silt,-rad,-rad,rad*2,rad*2);
        ctx.restore();
      }
      const count=lean?193:particles.length;
      for(let i=0;i<count;i++){
        const b=particles[i], fly=i>count*.32;
        if(fly && fracture<.02 && a.strength<.02) continue;
        const speed=fly?blast:0;
        const z=1.04+b.z*2.8-speed*b.speed;
        if(z<.28) continue;
        const xx=b.x*(fly?.44+3.6*speed:3.25)+.117*sin(t*.41+b.angle);
        const yy=b.side*((fly?.14+b.y*.28:.182+b.y*.94)
          -(fly?fracture:.21*fracture)*(.22+b.y*.31)+speed*(b.z-.46)*1.6
          +.08*cos(t*b.speed+b.angle)-bass*.13-a.body*.04);
        const x=xx*w/z, y=yy*h/z;
        if(Math.abs(x)>w*.7 || Math.abs(y)>h*.75)continue;
        const bright=b.size>.07;
        const rad=Math.max(.72,(.0018+.005*b.size)*size/z*(1+force*.55+a.air*.5));
        ctx.globalAlpha=clamp((fly?fracture+.6*a.strength:.8)*ease(.28,.79,z)*(.51+lightness+.29*sin(t*3+b.angle)))*(1-shot.singularity);
        ctx.fillStyle=bright?'#ffe7b2':'#17131a';
        if (bright && (blast>.02 || a.strength>.2)){
          ctx.strokeStyle='#ffce83';
          ctx.lineWidth=rad*.52;
          const stretch=.046*speed*b.speed+.014*a.strength;
          ctx.beginPath(); ctx.moveTo(x,y);ctx.lineTo(x-x*stretch,y-y*stretch);ctx.stroke();
        }
        ctx.fillRect(x,y,rad,rad*.84);
      }
      ctx.restore();
      const wave=shot.d>.79?shot.d-.839:shot.d-.7;
      const pressure=ease(-.022,0,wave)*(1-ease(0,.061,wave))*(1-shot.r);
      light(ctx,0,0,size*.86,'#ffaf63',pressure*.81);
      light(ctx,0,0,w*.59,'#ffd99a',pressure*.84,.029);
      light(ctx,-w*.4,0,size*.45,'#ffb874',.2*shock+.12*a.air);
      if(a.strength>.02) {
        ctx.save();
        ctx.scale(1,.49);
        const radius=a.wave*size*1.16;
        stroke(ctx,radius,1.4,'rgba(255,211,144,'+.26*a.strength+')');
        stroke(ctx,radius,size*.029,'rgba(255,211,144,'+.056*a.strength+')');
        ctx.restore();
      }
    },
    rings(ctx:Pen,w:number,h:number,s:Shot,cam:Camera,front:boolean) {
      const p=s.rings;
      if(p<=0 || p>.86) return;
      const size=Math.min(w,h);
      const recoil=ease(.3,.596,p);
      ctx.save();
      ctx.rotate(cam.angle*.69);
      for (let i=0;i<10;i++) {
        const side=i%2===0?1:-1;
        const j=Math.floor(i/2), column=j-2;
        const phase=clamp((p-.026*j-.009*(i%2))/.279);
        const turn=ease(.03,1,phase);
        const flight=1-turn;
        const opacity=ease(0,.19,phase)*(1-ease(.535,.84,p));
        if(opacity<.005)continue;
        const x=column*w*(.133+.039*recoil)+flight*w*(.78*side-.14*column);
        const y=side*h*(.047+.025*Math.abs(column)+recoil*(.172+.045*sin(j*4.1))
          +.27*flight-.211*sin(Math.PI*turn));
        const radius=size*(.104+.017*cos(j*4.65)+.23*flight+.031*recoil);
        const tilt=side*(.28*column+.23*sin(7*p+j)+flight*1.26);
        const minor=.275+.32*flight+.203*Math.abs(sin(j*4.1+8*p));
        ctx.save();
        ctx.globalAlpha=opacity;
        ctx.translate(x,y);
        if(!front) {
          light(ctx,0,0,radius*1.91,'#ff900d',.49+.34*recoil,.69);
          light(ctx,0,-side*radius*.14*recoil,radius*1.32,'#ffbc45',.51*recoil,.17);
        }
        ctx.rotate(tilt);
        ctx.scale(1,minor);
        // Split each inclined hoop at its equator, drawing the text in between.
        if(!front){
          ctx.globalCompositeOperation='lighter';
          for(let k=1;k<=4;k++) {
            ctx.save();
            ctx.globalAlpha*=.14*(1-k*.19);
            ctx.translate(k*radius*.29*flight*side,-side*recoil*radius*.29*k);
            stroke(ctx,radius*(1+.026*k),radius*.058,'#f58b16');
            ctx.restore();
          }
        }
        ctx.globalCompositeOperation='source-over';
        ctx.beginPath();
        ctx.rect(-radius*1.6,front?-.4:-radius*1.6,radius*3.2,radius*1.6+.5);
        ctx.clip();
        stroke(ctx,radius*.92,radius*.22,'#5d3112');
        band(ctx,dial,radius,.825,.999,side*11*p+i);
        ctx.globalCompositeOperation='lighter';
        stroke(ctx,radius*.924,radius*.174,'#ff810c62');
        stroke(ctx,radius*.833,radius*.028,'#ffa625');
        stroke(ctx,radius*.99,radius*.026,'#ffd784');
        for(let k=0;k<4;k++){
          const a=k*1.57+side*13*p+i;
          stroke(ctx,radius*1.015,radius*.038,'#ffd873',a,a+.36);
          light(ctx,radius*.94*cos(a),radius*.94*sin(a),radius*.51,'#ffbc4d',.92);
        }
        ctx.restore();
      }
      ctx.restore();
    },
    reversal(ctx:Pen,w:number,h:number,s:Shot,hand:number) {
      const {portal,r}=s, size=Math.min(w,h);
      if(!portal) return;
      const expand=ease(.46,.97,r);
      const radius=size*.43*ease(0,.32,r)+Math.hypot(w,h)*1.32*expand**3;
      if(radius<.5)return;
      const phase=hand*r*Math.PI;
      // Conceal the swap of hemispheres behind a pulse through the aperture.
      const flare=ease(.33,.495,r)*(1-ease(.5,.68,r));
      ctx.save();
      ctx.globalAlpha=portal;
      light(ctx,0,0,radius*1.73,'#01ba71',.37);
      light(ctx,0,0,Math.hypot(w,h)*1.32,'#8fffd9',flare);
      ctx.rotate(.36*phase);
      ctx.scale(1,.64+.36*ease(.13,.62,r));
      const bands=[[.766,.999,1.12],[.547,.766,-1.9],[.421,.547,2.61]];
      for(let i=0;i<bands.length;i++) {
        const [inside,outside,speed]=bands[i];
        const rad=radius*(1+.043*sin(i*2+11*r));
        ctx.save();
        ctx.rotate(-phase*speed);
        ctx.scale(1,1-.076*sin(phase+i));
        stroke(ctx,rad*(inside+outside)*.5,(outside-inside)*rad+.004*radius,'#110f0b');
        band(ctx,dial,rad,inside,outside,0);
        ctx.globalCompositeOperation='lighter';
        stroke(ctx,rad*inside,rad*.021,'#00ff9036');
        stroke(ctx,rad*inside,rad*.004,'#79ffb5');
        stroke(ctx,rad*outside,rad*.007,'#dbab654d');
        for(let j=0;j<5;j++){
          const a=j*tau/5;
          light(ctx,rad*inside*cos(a),rad*inside*sin(a),rad*.18,'#00ff92',.66);
          stroke(ctx,rad*(outside+.021),rad*.003,'#67ffbd9a',a,a+.74);
        }
        ctx.restore();
      }
      ctx.globalCompositeOperation='lighter';
      ctx.globalAlpha*=1-ease(.51,.71,r);
      for(const [speed,len] of [[-19,.75],[-7,.52]]) {
        ctx.save();
        ctx.rotate(r*speed-phase*.36);
        ctx.beginPath();
        ctx.moveTo(-.12*radius,0);
        ctx.lineTo(.13*radius,-.013*radius);
        ctx.lineTo(len*radius,0);
        ctx.lineTo(.13*radius,.013*radius);
        ctx.closePath();
        ctx.fillStyle='#ddffbc';ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha=portal;
      for(let i=0;i<186;i++){
        const b=particles[i];
        const a=b.angle-phase*b.speed*2, distance=radius*(.58+b.y*.74);
        const q=size*(.0009+b.size*.003);
        ctx.fillStyle=i%3?'#59fca1':'#fff2b1';
        ctx.fillRect(cos(a)*distance,sin(a)*distance,q,q);
      }
      light(ctx,0,0,size*.09,'#76ffc9',1-expand);
      ctx.restore();
    },
  };
}
