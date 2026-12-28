import { suite, test, expect } from '../helpers/test-harness.mjs';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { build } from 'esbuild';
import { readCue, choreography, chooseWorld, HandoffTiming, skipCue, skipMs, leadMs } from '../../src/owner/incursion/direction.ts';
import { reviewArmedMix } from '../../src/engine/flow/liveMix.ts';
import { ALL_THEME_MODES, THEME_MODES, usePlayerStore } from '../../src/stores/usePlayerStore.ts';
import { getThemeMeta } from '../../src/components/visualizer/themes/ThemeRegistry.ts';
import { Response as MusicResponse } from '../../src/owner/incursion/response.ts';

const idle = {status:'IDLE',plan:null,progress:0};
const arm = mode => ({
  status:'ARMED', progress:0,
  plan:{ outgoingTrackId:'a', incomingTrackId:'b', cueOutMs:91000, cueInMs:3500,
    durationMs:mode==='heavy' ? 4500 : 10000,rateIncoming:1.04,mixIntensity:mode },
});
const at = (time,flow=idle) => readCue('a',time,184000,flow);
suite('Incursion theme',()=>{
  test('Private scenes cannot be restored or auditioned through the public visualizer',()=>{
    expect(getThemeMeta('incursion')).toBe(undefined);
    expect(getThemeMeta('worlds')).toBe(undefined);
    expect(getThemeMeta('atlas')).toBe(undefined);
    expect(getThemeMeta('daastaan')).toBe(undefined);
    expect(THEME_MODES.includes('incursion')).toBe(false);
    expect(THEME_MODES.includes('worlds')).toBe(false);
    expect(THEME_MODES.includes('atlas')).toBe(false);
    expect(THEME_MODES.includes('daastaan')).toBe(false);
    expect(ALL_THEME_MODES.includes('incursion')).toBe(false);
    expect(ALL_THEME_MODES.includes('worlds')).toBe(false);
    expect(ALL_THEME_MODES.includes('atlas')).toBe(false);
    expect(ALL_THEME_MODES.includes('daastaan')).toBe(false);
    const { visualizerMode, auditionOriginMode, setVisualizerMode, startAuditionTheme }=usePlayerStore.getState();
    try {
      setVisualizerMode('incursion');
      expect(usePlayerStore.getState().visualizerMode).toBe('constellation');
      setVisualizerMode('worlds');
      expect(usePlayerStore.getState().visualizerMode).toBe('constellation');
      setVisualizerMode('daastaan');
      expect(usePlayerStore.getState().visualizerMode).toBe('constellation');
      startAuditionTheme('incursion');
      expect(usePlayerStore.getState().visualizerMode).toBe('constellation');
      startAuditionTheme('worlds');
      expect(usePlayerStore.getState().visualizerMode).toBe('constellation');
      startAuditionTheme('daastaan');
      expect(usePlayerStore.getState().visualizerMode).toBe('constellation');
    } finally {
      usePlayerStore.setState({visualizerMode,auditionOriginMode});
    }
    expect(existsSync('public/themes/previews/incursion.webp')).toBe(false);
    expect(existsSync('public/themes/previews/atlas.svg')).toBe(false);
    expect(existsSync('public/themes/previews/daastaan.webp')).toBe(false);
    expect(existsSync('public/themes/incursion') ? readdirSync('public/themes/incursion').length : 0).toBe(0);
    expect(existsSync('public/themes/atlas') ? readdirSync('public/themes/atlas').length : 0).toBe(0);
    expect(existsSync('public/themes/daastaan') ? readdirSync('public/themes/daastaan').length : 0).toBe(0);
    const catalogSrc = readFileSync('src/owner/reading-room.mjs', 'utf8');
    expect(catalogSrc.includes("id: 'incursion'")).toBe(true);
    expect(catalogSrc.includes("id: 'worlds'")).toBe(true);
    expect(catalogSrc.includes("id: 'daastaan'")).toBe(true);
    expect(catalogSrc.includes("const paper = 'marginalia'")).toBe(false);
    expect(catalogSrc.includes("const stack = 'afterimage'")).toBe(false);
    const worldsHostSrc = readFileSync('src/components/owner/OwnerWorldsTheme.tsx', 'utf8');
    const apiInitIdx = worldsHostSrc.indexOf('__gkOwnerWorlds = api');
    const loadIdx = worldsHostSrc.indexOf("loadOwnerModule<WorldsModule>(owner, 'worlds'");
    expect(apiInitIdx > 0 && loadIdx > apiInitIdx).toBe(true);
    const daastaanHostSrc = readFileSync('src/components/owner/OwnerDaastaanTheme.tsx', 'utf8');
    const daastaanApiIdx = daastaanHostSrc.indexOf('__gkOwnerDaastaan = api');
    const daastaanLoadIdx = daastaanHostSrc.indexOf("loadOwnerModule<DaastaanModule>(owner, 'daastaan'");
    expect(daastaanApiIdx > 0 && daastaanLoadIdx > daastaanApiIdx).toBe(true);
  });

  test('Catalog and live module require the confirmed primary account before reading any files',async()=>{
    // Run the actual route and owner verifier with a local session provider and a read counter.
    const { outputFiles } = await build({
      stdin: {resolveDir:process.cwd(),contents:`
        export { POST } from './src/app/api/owner/creative/route';
        export { reads } from 'node:fs/promises';
      `},
      platform:'node',format:'esm',bundle:true,write:false,
      define:{
        'process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED':'"true"',
        'process.env.NEXT_PUBLIC_SUPABASE_URL':'"https://example.invalid"',
        'process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'"test"',
      },
      plugins:[{name:'test-accounts',setup(builder){
        builder.onResolve({filter:/^(server-only|@supabase\/supabase-js|node:fs\/promises)$/},args=>({path:args.path,namespace:'fixture'}));
        builder.onLoad({filter:/.*/,namespace:'fixture'},({path})=>({contents:
          path==='server-only'?'':path==='node:fs/promises'?
            'export const reads=[]; export async function readFile(file){reads.push(file);return file;}':
            `export const createClient=()=>({auth:{async getUser(token){
              const email=token.startsWith('second')?'techsam927@gmail.com':
                token.startsWith('guest')?'guest@example.com':'saumyaparekh937@gmail.com';
              return {data:{user:{email,role:'authenticated',is_anonymous:token.startsWith('anonymous'),
                email_confirmed_at:token.startsWith('unconfirmed')?null:'2026-01-01'}}};
            }}});`
        }));
      }}],
    });
    const {POST,reads}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
    for(const asset of ['themes','live','worlds','daastaan']) {
      const call=who=>POST(new Request('https://example.invalid/api/owner/creative?asset='+asset,{
        method:'POST',headers:who?{Authorization:'Bearer '+who+'_local_test_session_1234'}:{},
      }));
      const start=reads.length;
      for (const [who,status] of [['',401],['unconfirmed',401],['anonymous',401],['guest',403],['second',403]]) {
        expect((await call(who)).status).toBe(status);
      }
      expect(reads.length).toBe(start);
      const allowed=await call('primary');
      expect(allowed.status).toBe(200);
      expect(allowed.headers.get('cache-control')).toBe('private, no-store');
      expect(reads.length).toBe(start+1);
      expect(reads[start].endsWith(asset+'.mjs')).toBe(true);
    }
  });
  test('A bass onset launches a wave, a held note sustains lift, and a pause holds both',()=>{
    const meter=new MusicResponse();
    const pulse={analysisAvailable:true,bass:0,mid:0,treble:0};
    const sample=(dt=16,isPlaying=true)=>meter.sample({isPlaying,pulse},dt,false,false);
    sample();
    pulse.bass=.82;
    const hit=sample();
    expect(hit.attack).toBe(1);
    expect(hit.wave).toBe(0);
    const next=sample(182);
    expect(next.wave>0 && next.strength>0).toBe(true);
    expect(sample(400,false).wave).toBe(next.wave);
    for(let i=0;i<65;i++)sample();
    const held=sample();
    expect(held.body>.8 && held.attack<.03 && held.strength===0).toBe(true);
  });
  test('Upper bands act independently. Missing FFT, seeking and reduced motion discard impacts',()=>{
    const meter=new MusicResponse();
    const pulse={analysisAvailable:true,bass:0,mid:.6,treble:.5};
    const sample=(reset=false,still=false)=>meter.sample({isPlaying:true,pulse},80,reset,still);
    const upper=sample();
    expect(upper.air>0 && upper.voice>0 && upper.body===0 && upper.attack===0).toBe(true);
    pulse.bass=1;
    expect(sample().strength).toBeGreaterThan(0);
    expect(sample(true).strength).toBe(0);
    expect(sample().attack).toBe(0);
    expect(sample(false,true).voice).toBe(0);
    pulse.analysisAvailable=false;
    const off=sample();
    expect(off.air+off.body+off.voice+off.attack+off.strength).toBe(0);
  });
  test('An overdue marker after a seek compresses the rings into live FLOW without holding audio',()=>{
    const clock=new HandoffTiming();
    const plan=arm('heavy');
    const wait=clock.sample(at(121000,plan),true);
    expect(wait.countdown<.7).toBe(true);
    const during=clock.sample(at(121800,{...plan,status:'EXECUTING',progress:.18}),false);
    expect(during.progress).toBe(.18);
    expect(during.countdown>.7 && during.countdown<1).toBe(true);
    const settled=clock.sample(at(124000,{...plan,status:'EXECUTING',progress:.8}),false);
    expect(settled.rewind).toBe(1);
    expect(clock.sample(at(5000),true).countdown).toBe(0);
  });
  test('Late vocal evidence adjusts only the incoming cue near the handoff',()=>{
    const summary=arm('heavy').plan;
    const updated={...summary,cueOutMs:97000,cueInMs:24000};
    const mix={...summary,summary};
    expect(reviewArmedMix(mix,updated,80000)).toBe(updated);
    const locked=reviewArmedMix(mix,updated,90000);
    expect(locked.cueOutMs).toBe(91000);
    expect(locked.cueInMs).toBe(24000);
    expect(summary.cueInMs).toBe(3500);
  });
  for (const mode of ['crossfade','light','heavy']) {
    test(mode+' honors a mid-track FLOW marker, independent of duration and seeks',()=>{
      const flow=arm(mode);
      const shot=t=>choreography(at(t,flow),mode,0,false);
      expect(shot(81000).d).toBe(0);
      expect(shot(88000).close).toBe(1);
      expect(shot(89700).rings).toBeGreaterThan(0);
      expect(shot(90000).close<0).toBe(true);
      expect(shot(91000).singularity).toBe(1);
      expect(shot(35000).rings).toBe(0);
      expect(at(88700).countdown).toBe(0);
    });
    test(mode+' interpolates both clocks and respects pause and the incoming deck rate',()=>{
      const flow={...arm(mode),status:'EXECUTING',progress:.18,
        frame:{incomingPositionMs:5000,outgoingPositionMs:93000}};
      const cue=at(93100,flow);
      expect(cue.incomingMs).toBe(5104);
      expect(cue.progress).toBe(.18+100/flow.plan.durationMs);
      const shot=choreography(cue,mode,0,false);
      expect(shot.portal).toBeGreaterThan(0);
      expect(shot.roll).toBe(choreography(at(93100,flow),mode,0,false).roll);
      expect(choreography(at(93100,{...flow,progress:.89}),mode,0,false).incoming).toBe(true);
    });
  }
  test('Natural end, queue cancellation, unrelated plan, missing duration and direct skips',()=>{
    expect(at(181000).countdown).toBe(.7);
    expect(at(184000).countdown).toBe(1);
    expect(readCue('z',89500,184000,arm('light')).countdown).toBe(0);
    expect(readCue('z',999999,0,idle).countdown).toBe(0);
    expect(skipCue(at(500),0,0).countdown).toBe(0);
    expect(skipCue(at(500),skipMs,0).rewind).toBe(1);
    expect(skipCue(at(500),500,1).rewind).toBeGreaterThan(0);
    expect(leadMs).toBe(10000);
  });
  test('Bass moves the horizons. Reduced motion suppresses impacts, roll and scattering.',()=>{
    expect(choreography(at(15000),'heavy',1,false).close).toBeGreaterThan(0);
    const calm=choreography(skipCue(at(500),700,1),'heavy',1,true);
    expect(calm.roll+calm.rings+calm.portal+calm.scatter+calm.bass+calm.fracture).toBe(0);
  });
  test('Distinct adjacent worlds even when songs share artwork',()=>{
    let prior=0;
    const seen = new Set();
    for(let i=0;i<100;i++){
      const world=chooseWorld('track'+i,'same-album',prior,7);
      expect(world===prior).toBe(false);
      seen.add(world);
      prior=world;
    }
    expect(seen.size).toBe(7);
  });
  test('Owner hide mode unlocks strictly after 5 consecutive center taps within window',async()=>{
    const { outputFiles } = await build({
      entryPoints: ['src/components/owner/creativeAccess.ts'],
      platform: 'node', format: 'esm', bundle: true, write: false,
      plugins: [{
        name: 'stub-hide-deps',
        setup(builder) {
          builder.onResolve({ filter: /^@\/lib\/account\// }, (args) => ({ path: args.path, namespace: 'stub' }));
          builder.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path }) => ({
            contents: path.endsWith('ownerAuth')
              ? 'export const OWNER_EMAIL="owner@example.com";'
              : path.endsWith('client')
                ? 'export const accountClient=()=>({});'
                : 'export const useIdentity=()=>null;',
          }));
        },
      }],
    });
    const { recordCenterHideTap, HIDE_MODE_TAP_WINDOW_MS } = await import(
      'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
    );
    let s = { count: 0, lastAt: 0 };
    for (let i = 1; i <= 4; i++) {
      s = recordCenterHideTap(s, 500, 500, 1000, 1000, i * 200);
      expect(s.unlock).toBe(false);
      expect(s.count).toBe(i);
    }
    // Edge tap resets streak
    s = recordCenterHideTap(s, 40, 500, 1000, 1000, 900);
    expect(s.count).toBe(0);
    expect(s.unlock).toBe(false);
    // Timeout resets streak to 1
    s = recordCenterHideTap(s, 500, 500, 1000, 1000, 1000);
    s = recordCenterHideTap(s, 500, 500, 1000, 1000, 1000 + HIDE_MODE_TAP_WINDOW_MS + 1);
    expect(s.count).toBe(1);
    // Four more timely center taps unlock on tap 5
    for (let i = 1; i <= 3; i++) {
      s = recordCenterHideTap(s, 500, 500, 1000, 1000, 3000 + i * 250);
      expect(s.unlock).toBe(false);
    }
    const unlocked = recordCenterHideTap(s, 500, 500, 1000, 1000, 4000);
    expect(unlocked.unlock).toBe(true);
    expect(unlocked.count).toBe(0);
  });
});

