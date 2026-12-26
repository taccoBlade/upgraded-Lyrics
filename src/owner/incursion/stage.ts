import { extractPaletteFromImage } from '@/lib/colorExtractor';
import type { LyricLine } from '@/lib/lrclib';
import type { FrameSnapshot } from '@/engine/types/runtime';
import type { usePlayerStore } from '@/stores/usePlayerStore';
import { findTimedLyricAtPosition, resolveFlowLyricArbitration } from '@/engine/flow/visual/FlowVisualDirector';
import { chooseWorld, choreography, HandoffTiming, hash, readCue, skipCue, skipMs } from './direction';
import { Response } from './response';
import { createEffects } from './effects';
import { camera, createTerrain, worlds } from './terrain';
import { Lettering, vocalPosition } from './type';

type Player = Pick<ReturnType<typeof usePlayerStore.getState>, 'currentTrack' | 'flowLiveTelemetry'
  | 'durationMs' | 'djMixIntensity' | 'syncOffsetMs'>;

interface Deck {
  id: string;
  index: number;
  accent: string;
  text: string;
  art: string;
}
function newDeck(id: string, art: string, previous: number): Deck {
  const index = previous < 0 ? 0 : chooseWorld(id,art,previous,worlds.length);
  return { id, art, index, accent: worlds[index].sun, text: '' };
}

export function createStage(host: HTMLElement, canvas: HTMLCanvasElement) {
  const ctx=canvas.getContext('2d');
  if (!ctx) return null;
  const terrain=createTerrain(host);
  const words=new Lettering();
  const timing=new HandoffTiming();
  let current: Deck | undefined, pending: Deck | undefined;
  let skip: { old: Deck; start: number; from: number } | undefined;
  const music = new Response();
  let lastClose=0, lastTime=-1;
  const pointer = { x: 0, y: 0, at: -Infinity };
  const followPointer = (e: PointerEvent) => {
    pointer.x = e.clientX / Math.max(1, window.innerWidth) - .5;
    pointer.y = e.clientY / Math.max(1, window.innerHeight) - .5;
    pointer.at = performance.now();
  };
  window.addEventListener('pointermove', followPointer, { passive: true });
  let renderedAt=-Infinity, lastLabel='', currentWidth=0, currentHeight=0;
  let committed='', snapshotTime=0, wasPlaying=false;
  let lastLyrics: LyricLine[] | undefined, offset=0;
  let incomingArt: HTMLImageElement | null=null;
  let dirty=true;
  const effects=createEffects(()=>{dirty=true;});
  const resize=new ResizeObserver(()=>{ dirty=true; });
  resize.observe(host);
  const first=terrain.preload(0);
  if (!first.complete) first.onload=()=>{dirty=true;};
  document.fonts?.ready.then(()=>{words.invalidate();dirty=true;});

  function prepare(id: string, art: string, world: number) {
    const deck = newDeck(id,art,world);
    const image = terrain.preload(deck.index);
    if (!image.complete) image.onload=()=>{dirty=true;};
    if (incomingArt) incomingArt.onload=null;
    if (art) {
      incomingArt = new Image();
      incomingArt.crossOrigin='anonymous';
      incomingArt.decoding='async';
      incomingArt.onload=()=>{
        if (!incomingArt || pending!==deck) return;
        deck.accent=extractPaletteFromImage(incomingArt,[deck.accent,deck.accent,deck.accent,deck.accent])[2];
        dirty=true;
      };
      incomingArt.src=art;
    }
    return deck;
  }

  return {
    draw(snap: FrameSnapshot, state: Player, lyrics: LyricLine[], incoming: LyricLine[], reduced: boolean, lean: boolean) {
      const track = state.currentTrack;
      const id = track.id || track.title || '';
      const time = Math.max(0,snap.timeMs);
      const flow = state.flowLiveTelemetry;
      const changed = current?.id !== id;
      const interval = lean || reduced ? 1000/30 : 1000/60;
      const now = performance.now();
      if (!dirty && !changed && wasPlaying===snap.isPlaying) {
        if (!snap.isPlaying && time===lastTime && lastLyrics===lyrics && state.syncOffsetMs===offset) return;
        if (now-renderedAt < interval-1 && Math.abs(time-lastTime)<90) return;
      }
      renderedAt=now;
      dirty=false;
      wasPlaying=snap.isPlaying;
      lastLyrics=lyrics;
      offset=state.syncOffsetMs;

      if (!current || changed) {
        const old=current;
        current=pending?.id===id ? pending : newDeck(id,track.albumArt,old?.id ? old.index : -1);
        const image=terrain.preload(current.index);
        if (!image.complete) image.onload=()=>{dirty=true;};
        pending=undefined;
        skip=old?.id && id && committed!==id ? { old,start:time,from:lastClose } : undefined;
        committed='';
        lastTime=-1;
      }
      const palette=track.palette?.[2];
      if (palette && /^#[0-9a-f]{6}$/i.test(palette)) current.accent=palette;
      const jump=lastTime<0 || time<lastTime-90 || time-lastTime>600;
      let cue=timing.sample(readCue(id,time,state.durationMs || track.durationMs,flow),jump);
      if (cue.next && (pending?.id!==cue.next || pending.art!==(flow.plan?.incomingAlbumArt||''))) {
        pending=prepare(cue.next,flow.plan?.incomingAlbumArt || '',current.index);
      }
      if (cue.mixing && cue.rewind>=.5) committed=cue.next;
      if (!cue.mixing && (cue.next || time<lastTime-450 || time-snapshotTime>1000)) committed='';
      if (cue.mixing) snapshotTime=time;
      if (!cue.next && !committed) pending=undefined;
      if (skip) {
        const age = time-skip.start;
        if (age>=skipMs || age<0 || cue.mixing || (jump && lastTime>=0)) skip=undefined;
        else cue=skipCue(cue,age,skip.from);
      }
      const dt=jump ? 0 : Math.max(0,time-lastTime);
      const sound=music.sample(snap,dt,jump,reduced);
      lastTime=time;
      lastClose=cue.countdown;
      const shot=choreography(cue,state.djMixIntensity,sound.attack,reduced);
      const deck=skip && !shot.incoming ? skip.old : shot.incoming && pending ? pending : current;
      const hand=(hash((skip ? current : pending || current).id)&1) ? 1 : -1;
      const position=time+state.syncOffsetMs;
      const nextPosition=cue.incomingMs+state.syncOffsetMs;
      const active=findTimedLyricAtPosition(lyrics,position,0);
      let text=active.line?.text.trim() ?? (lyrics.length ? '' : track.title);
      let age=active.line ? position-active.line.timeMs : 1000;
      let progress=active.line ? vocalPosition(text,snap.sync) : 0;
      current.text=text;
      if (skip && !shot.incoming) {
        text=skip.old.text;
        age=1000;
        progress=0;
      } else if (cue.mixing && pending) {
        const lines=resolveFlowLyricArbitration({
          phase:'blending', blendProgress:cue.progress,
          outgoingGain:flow.frame?.outgoingGain ?? 1-cue.progress,
          incomingGain:flow.frame?.incomingGain ?? cue.progress,
          outgoingPositionMs:position, incomingPositionMs:nextPosition,
          outgoingLyrics:lyrics,incomingLyrics:incoming,
        });
        if (lines.primarySource==='incoming' && lines.primaryLine) {
          text=lines.primaryLine.text.trim();
          age=nextPosition-lines.primaryLine.timeMs;
          progress=0;
        } else if (shot.incoming && (cue.progress>=.52 || !lines.primaryLine)) {
          const next=findTimedLyricAtPosition(incoming,nextPosition,0);
          text=next.line?.text.trim() ?? (incoming.length ? '' : flow.plan?.incomingTitle || '');
          age=next.line ? nextPosition-next.line.timeMs : 1000;
          progress=0;
        }
      }
      if (lastLabel!==text) {
        lastLabel=text;
        canvas.setAttribute('aria-label',text || 'Incursion');
      }
      const density=Math.min(window.devicePixelRatio || 1,lean ? 1 : 1.65,
        Math.sqrt((lean ? 990000 : 2600000)/Math.max(1,host.clientWidth*host.clientHeight)));
      const w=Math.max(2,Math.round(host.clientWidth*density)), h=Math.max(2,Math.round(host.clientHeight*density));
      if (w!==currentWidth || h!==currentHeight) {
        currentWidth=canvas.width=w;
        currentHeight=canvas.height=h;
      }
      // Hold the local camera and bodies at impact, then unwind on the mix.
      const beatTime=cue.mixing ? time-cue.progress*(flow.plan?.durationMs || 0) : time;
      const freezeTime=beatTime-(cue.countdown-.70)*10000;
      const movieTime=shot.incoming && cue.mixing ? cue.incomingMs
        : beatTime+(freezeTime-beatTime)*shot.freeze-(shot.incoming ? 0 : 3000*shot.r);
      const weight = reduced || !snap.isPlaying ? 0 : Math.exp((pointer.at-now)/900)*(1-shot.freeze);
      const cam=camera(reduced ? 0 : movieTime/1000,shot,hand,reduced,sound,
        [pointer.x,pointer.y,weight]);
      terrain.draw(deck.index,deck.accent,cam,shot,w,h);
      ctx.clearRect(0,0,w,h);
      ctx.save();
      ctx.translate(w*.5,h*.5);
      effects.atmosphere(ctx,w,h,cam,shot,lean);
      effects.rings(ctx,w,h,shot,cam,false);
      words.draw(ctx,w,h,cam,shot,text,age,deck.accent,progress,reduced,lean);
      effects.rings(ctx,w,h,shot,cam,true);
      effects.reversal(ctx,w,h,shot,hand);
      ctx.restore();
    },
    dispose() {
      window.removeEventListener('pointermove', followPointer);
      resize.disconnect();
      if (incomingArt) incomingArt.onload=null;
      effects.dispose();
      terrain.dispose();
    },
  };
}

