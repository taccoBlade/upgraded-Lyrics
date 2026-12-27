import assert from 'node:assert/strict';
import fs from 'node:fs';
import { suite, test } from '../helpers/test-harness.mjs';

const { fonts, hookText, matchFont, treatments } = await import('../../src/components/owner/CinemaHook.tsx');
const { VIDEO_HOOK_PRESETS, REDDIT_DRAFTS } = await import('../../src/components/owner/productionKit.ts');
const { parseSongs, timing, clock } = await import('../../src/components/owner/cinemaQueue.ts');
const { bestMatch, score, startTake } = await import('../../src/owner/take.ts');
const { runSequence } = await import('../../src/components/owner/sequence.ts');

const csv = '\uFEFFid,title,artist,theme,themes,start_sec,duration_sec,ig_caption,ig_hashtags,ig_hook\r\n' +
  'a,"Test, ""Test""",Artist,FLORA,5:PUNK|0:THERMAL,43.25,13.5,"Keep it\r\nmoving",#one #two #three #four #five,Test hook';

suite('Cinema production house', () => {
  test('Primary verification protects both entry points and the separately served recording controller', () => {
    const route = fs.readFileSync('src/app/api/owner/creative/route.ts','utf8');
    assert.equal(route.match(/await requireOwner\(request, true\)/g)?.length, 2);
    assert.ok(route.includes('generated/studio.mjs'));
    assert.ok(fs.readFileSync('src/components/owner/creativeAccess.ts','utf8').includes('=== OWNER_EMAIL'));
    assert.ok(fs.readFileSync('recorder/access.mjs','utf8').includes('await requireOwner('));
  });

  test('All 16 faces come from layout and all 50 hooks are distinct and editable', () => {
    const layout = fs.readFileSync('src/app/layout.tsx','utf8');
    assert.equal(fonts.length, 16);
    assert.equal(new Set(fonts.map(f=>f.face)).size,16);
    assert.equal(new Set(fonts.map(f=>f.name)).size,16);
    for (const f of fonts) assert.ok(layout.includes(f.face.replaceAll(' ','+')) || layout.includes(f.face.replaceAll(' ','_')),f.face);
    assert.equal(matchFont('PUNK'),'Street Marker');
    assert.equal(matchFont('JS TERMINAL'),'Dev Terminal');
    assert.deepEqual(treatments,['Gold','Ink','White','Glass']);
    assert.equal(VIDEO_HOOK_PRESETS.length,50);
    assert.equal(new Set(VIDEO_HOOK_PRESETS.map(s=>s.toLowerCase().trim())).size,50);
    assert.ok(!VIDEO_HOOK_PRESETS.join('').includes('—'));
    assert.equal(hookText(null,'CSV'),'CSV');
    assert.equal(hookText('manual','CSV'),'manual');
    assert.equal(hookText(VIDEO_HOOK_PRESETS[0],'CSV'),VIDEO_HOOK_PRESETS[0]);
    assert.deepEqual(REDDIT_DRAFTS.map(r=>r.sub),['r/SideProject','r/design','r/webdev','r/androidapps']);
  });

  test('BOM, embedded CRLF, escaped quotes, single theme precedence and checkmarks survive replacement', () => {
    const [song] = parseSongs(csv);
    assert.equal(song.title,'Test, "Test"');
    assert.equal(song.theme,'type-garden');
    assert.equal(song.fullPost,'Keep it\r\nmoving\n\n#one #two #three #four #five');
    assert.equal(parseSongs(csv.replace('FLORA,',','),[{...song,done:true}])[0].theme,'vandal');
    assert.equal(parseSongs(csv,[{...song,done:true}])[0].done,true);
    assert.throws(()=>parseSongs(csv.replace(' #five','')),/5 hashtags/);
    assert.throws(()=>parseSongs(csv.replace('FLORA','unknown')),/theme/);
    assert.throws(()=>parseSongs(csv.replace('43.25','NaN')),/start_sec/);
    assert.throws(()=>parseSongs(csv.replace('43.25','-1')),/start_sec/);
    assert.throws(()=>parseSongs(csv+'\r\n'+csv.split('\r\n').slice(1).join('\r\n')),/unique/);
  });

  test('Exact current credits preferred, including multilingual tracks. Unrelated results never substituted', () => {
    const song = {title:'कुछ', artist:'कल'};
    assert.equal(score(song,song),2);
    assert.equal(score({title:'कुछ',artist:'कलम'},song),0);
    const other = {...song,id:'other',artist:'Unknown'};
    assert.equal(bestMatch([other],song),undefined);
    const exact = {...song,id:'exact'};
    const feature = {...song, artist:'कल & Guest',id:'feature'};
    assert.equal(bestMatch([feature,exact],song),exact);
    assert.equal(score({...song,title:'कुछ (cover)'}, song),0);
  });

  test('Fractional and full cues, manual duration, and start under three seconds', () => {
    const [song] = parseSongs(csv);
    assert.deepEqual(timing('csv',song),{start:43.25,preRoll:40.25,seconds:13.5});
    assert.deepEqual(timing('full',song),{start:0,preRoll:0,seconds:null});
    assert.equal(timing('manual',song).seconds,null);
    assert.equal(timing('15',{...song,startSec:1}).preRoll,0);
    assert.equal(timing('30').seconds,30);
    assert.equal(clock(59.9999),'1:00');
  });

  test('The 25s deadline includes a hung catalog search and cancels late matches without clearing the queue', async () => {
    const globals = ['window','document','setTimeout','clearTimeout','cancelAnimationFrame'];
    const original = globals.map(key=>Object.getOwnPropertyDescriptor(globalThis,key));
    const doc = new EventTarget();
    doc.documentElement = {dataset:{}};
    const [song] = parseSongs(csv);
    const events=[];
    let expire, late, signal, result;
    const state={
      currentTrack:{id:'other',title:'Other',artist:'Other'}, mode:'demo',
      isHudVisible:true,isHudDimmed:true,visualizerMode:'void',auditionOriginMode:null,
      startAuditionTheme:m=>events.push(m),cancelAuditionTheme:()=>events.push('restore'),
      setIsPlaying:v=>events.push(['playing',v]),setIsHudVisible:v=>events.push(['hud',v]),
      setIsHudDimmed:v=>events.push(['dim',v]),playGatekeepTrack:()=>events.push('unexpected play'),
    };
    try {
      Object.assign(globalThis,{
        document:doc,window:new EventTarget(),cancelAnimationFrame:()=>{},
        setTimeout(fn,ms){ if(ms===25000)expire=fn;return 1; },clearTimeout:()=>{},
      });
      startTake({song,...timing('csv',song),title:song.title,theme:song.theme,
        player:{getState:()=>state,subscribe:()=>()=>{}},suspendPrivate:()=>{},status:()=>{},
        search:(_,abort)=>{signal=abort;return new Promise(resolve=>{late=resolve;});},done:r=>{result=r;},
      });
      assert.equal(doc.documentElement.dataset.cinemaRecording,'ig');
      expire();
      assert.match(result.error,/25s/);
      assert.ok(signal.aborted);
      late([song]);
      await Promise.resolve();
      assert.deepEqual(events,['type-garden',['hud',false],['playing',false],'restore',['hud',true],['dim',true]]);
      assert.equal(doc.documentElement.dataset.cinemaRecording,undefined);
    } finally {
      globals.forEach((key,i)=>{if(original[i])Object.defineProperty(globalThis,key,original[i]);else delete globalThis[key];});
    }
  });

  test('Run remaining reuses one share, retries and skips without checking the wrong row, pauses after flush', async () => {
    const actions = [];
    const received = [];
    const stream = { readyState:'live',getVideoTracks:()=>[stream], getTracks:()=>[stream],
      clone(){ actions.push('clone'); return {}; }, stop(){ actions.push('release'); } };
    let flush;
    const control=runSequence({
      rows:['one','two','three'], display:Promise.resolve(stream), batch:true,
      progress:()=>{}, setup:row=>({row}),
      receive:(result,row)=>received.push(row),
      start:({row,done})=>{
        actions.push(row);
        flush=()=>done({taken:true});
        return ()=>done({interrupted:true});
      },
      finish:(error,row)=>actions.push('next '+row),
    });
    await Promise.resolve();
    control('retry');
    await Promise.resolve();
    control('skip');
    await Promise.resolve();
    control('pause');
    assert.deepEqual(received,[]);
    flush();
    assert.deepEqual(received,['two']);
    assert.deepEqual(actions,['clone','one','clone','one','clone','two','release','next three']);
  });
});
