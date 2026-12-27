// Standalone GPU smoke test with synthetic timing labels and a silent local WAV.
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { parseCsvRows, findFfmpeg } from '../../recorder/lib.mjs';
import { stageBundle, recordMaster, verifyGpu } from '../../recorder/render.mjs';
import { editOptions, runFfmpegCut, exportBatch, muxSource } from '../../recorder/encode.mjs';

const ffmpeg = findFfmpeg();
assert.ok(ffmpeg);
await fs.mkdir('scratch',{recursive:true});
const dir = await fs.mkdtemp(path.resolve('scratch/cinema-batch-'));
const wav = path.join(dir,'silence.wav');
execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i','anullsrc','-t','6',wav],{windowsHide:true});
const songs = parseCsvRows('id,title,artist,start_sec,duration_sec,themes,audio_file,ig_hook\r\nfixture,Test clip,Studio,1,2,0:LEFT ON READ|1:VOID,silence.wav,POV: You’re editing a Reel');
const tracks = [{ id:'fixture', title:'Test clip', artist:'Studio',album:'Smoke test',albumArt:'', durationMs:6000,
  lyrics:[{timeMs:0,text:'Frame check'},{timeMs:1200,text:'Camera one'},{timeMs:1800,text:'Camera two'},{timeMs:2400,text:'End of test'}] }];
assert.throws(()=>muxSource(dir,'../silence.wav'));
songs[0].audioPath = muxSource(dir,songs[0].audioFile);
const edit = editOptions({ trimIn:.2, trimOut:.3, fadeIn:.15, fadeOut:.25 });
const bundle = await stageBundle();
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--disable-software-rasterizer'] });
const signal = new AbortController().signal;
const files = [];
try {
  console.log('GPU',await verifyGpu(browser));
  for (const format of ['9:16','16:9']) {
    const [cut] = await recordMaster({browser,bundle,dir,assets:dir,format,songs,tracks,signal,treatment:'Gold',progress(){}});
    const name = cut.tag+'.mp4';
    await runFfmpegCut(ffmpeg,cut.file,path.join(dir,name),{...cut,fps:30},edit,signal);
    const ffprobe=path.join(path.dirname(ffmpeg),process.platform==='win32'?'ffprobe.exe':'ffprobe');
    const result = JSON.parse(execFileSync(ffprobe,['-v','error','-show_streams','-show_format','-of','json',path.join(dir,name)],{windowsHide:true}));
    const [video,audio]=result.streams;
    assert.equal(video.pix_fmt,'yuv420p');
    assert.equal(video.color_range,'tv');
    assert.deepEqual([video.width,video.height],format==='9:16'?[1080,1920]:[1920,1080]);
    assert.equal(audio.codec_name,'aac');
    assert.ok(Math.abs(Number(result.format.duration)-1.5)<.1);
    const frame=execFileSync(ffmpeg,['-loglevel','error','-ss','0.8','-i',path.join(dir,name),'-frames:v','1','-vf','scale=120:120','-f','rawvideo','-pix_fmt','gray','pipe:1'],{windowsHide:true});
    assert.ok(new Set(frame).size>12, 'Expected a rendered picture');
    files.push({name});
  }
  await exportBatch(dir,files,songs,edit);
  assert.ok((await fs.stat(path.join(dir,'gatekeep-reels.zip'))).size>10000);
  console.log('PASS batch trims, fades, picture, audio mux, both dimensions, color and tracker ZIP',dir);
} finally {
  await browser.close();
}
