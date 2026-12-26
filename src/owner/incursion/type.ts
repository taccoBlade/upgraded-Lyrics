import { MULTILINGUAL_FALLBACK_STACK } from '@/lib/typographyEngine';
import type { Camera } from './terrain';
import type { WordSyncState } from '@/engine/types/sync';
import { clamp, ease, type Shot } from './direction';

type Pen = CanvasRenderingContext2D;
interface Letter { x: number; y: number; text: string; }
const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const split = (value: string) => segmenter
  ? Array.from(segmenter.segment(value), s => s.segment) : Array.from(value);

const family = 'Cinzel, "Times New Roman", Georgia, '+MULTILINGUAL_FALLBACK_STACK;
const font = (px: number) => '700 '+px+'px '+family;

// Use the word clock only when its tokens belong to the visible line. A
// handoff can change the lyric source before the primary clock catches up.
export function vocalPosition(line:string,sync:WordSyncState) {
  const {activeWordIndex:index, words}=sync;
  if(!words?.[index] || sync.isWaitingForVocal) return sync.progress;
  const normalized=(text:string)=>text.replace(/\s+/gu,'');
  if(normalized(words.map(w=>w.text).join(''))!==normalized(line))return sync.progress;
  const before=normalized(words.slice(0,index).map(w=>w.text).join(''));
  const width=split(normalized(words[index].text)).length;
  return (split(before).length+width*clamp(sync.wordProgress))/Math.max(1,split(normalized(line)).length);
}

function layout(ctx: Pen, line: string, w: number, h: number) {
  const limit = w*.785;
  let size = Math.min(h*.069,w*.078);
  let rows: string[] = [];
  do {
    ctx.font=font(size);
    const measure=(str:string)=>ctx.measureText(str).width+Math.max(0,str.length-1)*size*.082;
    rows=[''];
    for(const word of line.split(/\s+/)) {
      const idx=rows.length-1;
      const test=(rows[idx]+' '+word).trim();
      if (measure(test)<=limit) rows[idx]=test;
      else if (measure(word)<=limit) rows.push(word);
      else for (const letter of split(word)) {
        const last=rows.length-1;
        if (measure(rows[last]+letter)>limit) rows.push(letter);
        else rows[last]+=letter;
      }
    }
    if (rows.length*size*1.09<=h*.24 || size<=13) break;
    size*=.88;
  } while (size>1);
  const letters: Letter[]=[];
  rows.forEach((row,j)=>{
    // Preserve shaping in connected scripts. Latin, Indic and CJK break at
    // graphemes, so a vowel mark or a joined emoji travels with its base.
    const parts=/[\u0600-\u08ff]/.test(row) ? [row] : split(row);
    const spacing=size*.082;
    let x=-(parts.reduce((sum,v)=>sum+ctx.measureText(v).width,0)+spacing*(parts.length-1))/2;
    for (const text of parts) {
      const width=ctx.measureText(text).width;
      if (text.trim()) letters.push({x:x+width*.5,y:(j-(rows.length-1)/2)*size*1.09,text});
      x+=width+spacing;
    }
  });
  return {letters,size};
}

export class Lettering {
  private key = '';
  private layout: ReturnType<typeof layout> = { letters: [], size: 0 };
  invalidate() { this.key=''; }
  draw(ctx: Pen,w: number,h: number,cam: Camera,shot: Shot,text: string,age: number,
    accent: string,progress: number,reduced: boolean,lean: boolean) {
    if (!text || shot.veil>.997) return;
    const key=w+'|'+h+'|'+text;
    if (key!==this.key) {
      this.layout=layout(ctx,text.toUpperCase(),w,h);
      this.key=key;
    }
    const {letters,size}=this.layout;
    const {t,sound:a}=cam;
    const {scatter,shock}=shot;
    const f=Math.max(h,w)*1.32;
    const leanAngle=.137*Math.cos(t*.46)*cam.drift+cam.pointer[0]*cam.pointer[2]*.24;
    const gradient=ctx.createLinearGradient(0,-size*.53,0,size*.62);
    gradient.addColorStop(0,'#ffe2b7');
    gradient.addColorStop(.24,'#fffdf5');
    gradient.addColorStop(.45,'#e7f1fa');
    gradient.addColorStop(.51,'#a2b0bb');
    gradient.addColorStop(.56,'#e4ded5');
    gradient.addColorStop(.77,'#fff9eb');
    gradient.addColorStop(1,accent);
    ctx.save();
    ctx.rotate(cam.angle*.23+.78*shot.singularity);
    const pull=(1-shot.singularity*.969)*(1+.032*a.voice+.023*shot.bass);
    ctx.scale(pull,pull);
    ctx.font=font(size);
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.lineJoin='round';
    ctx.lineWidth=Math.max(.66,size*.017);
    // The shadow stays on the distant plane while the face and side walls move.
    const depth=lean?3:6;
    const focus=clamp(progress)*letters.length-.5;
    const width=Math.min(w*.57,Math.max(size*3,...letters.map(l=>Math.abs(l.x)+size*1.6)));
    ctx.save();
    ctx.scale(width,size*(1.7+Math.abs(letters[0]?.y??0)/size));
    const shade=ctx.createRadialGradient(0,0,0,0,0,1);
    shade.addColorStop(0,'#13141859');shade.addColorStop(.54,'#16152145');shade.addColorStop(1,'#05091400');
    ctx.globalAlpha=1-scatter;
    ctx.fillStyle=shade;ctx.fillRect(-1,-1,2,2);
    ctx.restore();
    letters.forEach((letter,i)=>{
      const k=i/Math.max(1,letters.length-1);
      const enter=reduced ? 1 : ease(-55,215,age-k*103);
      if(enter<=0)return;
      const sung=progress>0&&progress<1 ? Math.max(0,1-Math.abs(focus-i)/2.23) : 0;
      const lift=sung*(.42+.58*a.voice)*cam.drift;
      const ripple=a.strength*Math.exp(-(((Math.abs(k-.5)-a.wave*.6)*11)**2));
      const spread=scatter*(.56+.44*Math.abs(Math.sin(i*2.7)));
      const side=i%2===0 ? -1:1;
      const swing=cam.drift*Math.sin(.7*t+k*4);
      const dz=letter.x*leanAngle+spread*f*.24*Math.cos(41*i)-.19*f*(1-enter)+f*(lift*.085+ripple*.062);
      const z=f/(f-dz);
      const x=(letter.x*(1+scatter*.39)+Math.sin(i*81)*w*.12*spread)*z;
      const y=(letter.y+size*(.031*swing+.33*(1-enter)-lift*.094-ripple*.081+.08*shock*Math.sin(17*t+9*k))
        +h*.145*side*spread)*z;
      const yaw=leanAngle+.105*cam.drift+spread*Math.sin(i*4+t)*1.33+.96*(1-enter);
      const pitch=.134*cam.drift+spread*Math.cos(i*3+t);
      const scale=z*(.938+.062*enter+.058*shock*Math.sin(k*11-5*t));
      ctx.save();
      ctx.globalAlpha=enter*(1-.76*scatter*scatter)*(1-shot.veil);
      ctx.translate(x,y);
      ctx.rotate(spread*Math.sin(i*14+t)*1.21 + .044*shock*side);
      ctx.scale(scale*Math.cos(yaw),scale*Math.cos(pitch));
      ctx.shadowColor='#060810f7';
      ctx.shadowOffsetY=size*.085;
      ctx.shadowBlur=size*.193;
      ctx.fillStyle='#101520';
      ctx.fillText(letter.text,0,size*.038);
      ctx.shadowColor='transparent';
      // Sample the glyph along its local depth axis and project each slice.
      for(let j=depth;j>0;j--){
        const back=j*size*.206/depth;
        const parallax=f/(f+back);
        ctx.fillStyle=j===1?'#aa8b67':j===depth?'#0d1220':'#333941';
        ctx.fillText(letter.text,(Math.sin(yaw)*back-x*(1-parallax)),Math.sin(pitch)*back+size*.014);
      }
      ctx.strokeStyle='#ffffff9c';
      ctx.strokeText(letter.text,0,0);
      ctx.fillStyle=gradient;
      ctx.fillText(letter.text,0,0);
      if(sung>.01) {
        ctx.globalAlpha*=sung*.86;
        ctx.shadowColor=accent;
        ctx.shadowBlur=size*(.18+a.voice*.41);
        ctx.fillStyle='#ffdfa0';
        ctx.fillText(letter.text,0,0);
        if(!reduced && sung>.55) {
          ctx.globalCompositeOperation='lighter';
          ctx.shadowBlur=0;
          const x=(focus-i)*size*.46;
          const glint=ctx.createRadialGradient(x,0,0,x,0,size*.59);
          glint.addColorStop(0,'#ffdd9882');glint.addColorStop(1,'#ffbc5000');
          ctx.scale(1,.2);
          ctx.fillStyle=glint;ctx.fillRect(x-size,-size,2*size,2*size);
        }
      }
      ctx.restore();
    });
    ctx.restore();
  }
}

