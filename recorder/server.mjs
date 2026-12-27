#!/usr/bin/env node
// Local companion only. Run from the project root with npm run recorder.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { authorize } from './access.mjs';
import { parseCsvRows, findFfmpeg, fetchTrackMetadata } from './lib.mjs';
import { stageBundle, recordMaster, verifyGpu } from './render.mjs';
import { editOptions, muxSource, sourceLengthMs, runFfmpegCut, exportBatch } from './encode.mjs';
import { buildTracker } from './tracker.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.RECORDER_PORT) || 4100;
const origin = `http://127.0.0.1:${port}`;
const sample = path.join(root,'gatekeep-30-songs-single-theme.csv');
const ffmpeg = findFfmpeg();
let job, active;
let state = {running:false,summary:'Ready',progress:0,files:[]};

async function encode(job, settings, signal) {
  const {songs,cuts,dir} = job;
  const edit = editOptions(settings);
  // Each recut goes to a new directory. Keep the masters and earlier exports.
  const jobId = randomUUID();
  const output = path.join(dir,jobId);
  const files = [];
  for (const [index,cut] of cuts.entries()) {
    signal.throwIfAborted();
    const name = `${cut.tag}/${cut.id}-${cut.tag}.mp4`;
    state.summary = 'Encoding ' + name;
    state.progress = .7 + index / cuts.length * .29;
    await fsp.mkdir(path.join(output,cut.tag),{recursive:true});
    await runFfmpegCut(ffmpeg,cut.file,path.join(output,name),{...cut,fps:settings.fps===60 ? 60 : 30},edit,signal);
    files.push({name,url:`/api/file?job=${jobId}&index=${index}`, audio:!!cut.audioFile});
  }
  signal.throwIfAborted();
  await exportBatch(output,files,songs,edit);
  job.output = output;
  Object.assign(state,{jobId,files,progress:1,summary:`${files.length} clips · ZIP ready`});
}

async function record(songs, settings, signal) {
  const dir = path.join(root,'output',randomUUID());
  const assets = path.join(dir,'assets');
  const browser = await chromium.launch({
    channel:'chrome', headless:!settings.headed,
    args:['--enable-gpu','--disable-software-rasterizer','--disable-background-timer-throttling'],
  });
  const close = () => { void browser.close().catch(()=>{}); };
  signal.addEventListener('abort',close,{once:true});
  const cuts = [];
  try {
    signal.throwIfAborted();
    state.gpu = await verifyGpu(browser);
    state.summary = 'Preparing the lyric stage';
    const bundle = await stageBundle();
    const tracks = [];
    for (const song of songs) {
      signal.throwIfAborted();
      state.summary = 'Preparing ' + song.title;
      const data = await fetchTrackMetadata(song,assets,signal);
      if (data.lyrics.length < 2) throw new Error('No synced lyrics for ' + song.title + '. Check the title or supply an LRC.');
      if (song.audioPath) data.durationMs = sourceLengthMs(ffmpeg,song.audioPath);
      const full = settings.format !== '9:16' && settings.fullYoutube;
      if (full && !data.durationMs) throw new Error('Full duration unknown for '+song.title+'. Supply local audio.');
      const end = Math.round((song.startSec+song.durationSec)*1000);
      if (data.durationMs && end>data.durationMs && (!full || settings.format==='both')) {
        throw new Error('The clip extends past the end of '+song.title);
      }
      if (!data.durationMs) data.durationMs = Math.max(end,data.lyrics.at(-1).timeMs);
      tracks.push(data);
    }
    const formats = settings.format === 'both' ? ['9:16','16:9'] : [settings.format];
    for (const [index,format] of formats.entries()) {
      const progress = (i,fraction) => {
        state.summary = `${format} · ${i+1}/${songs.length} · ${songs[i].title}`;
        state.progress = .7*(index+(i+fraction)/songs.length)/formats.length;
      };
      cuts.push(...await recordMaster({
        browser,bundle,assets,dir,format,songs,tracks,signal,progress,
        full:!!settings.fullYoutube,treatment:settings.treatment,
      }));
    }
  } finally {
    signal.removeEventListener('abort',close);
    await browser.close();
  }
  job = {dir,cuts,songs};
  await encode(job,settings,signal);
}

function run(task) {
  active = new AbortController();
  Object.assign(state,{running:true,progress:0,summary:'Checking desktop'});
  const { signal } = active;
  void task(signal).catch(err => {
    state.summary = signal.aborted ? 'Stopped' : err.message;
    state.failed = true;
  }).finally(()=>{
    state.running = false;
    active = null;
  });
}

async function read(req) {
  const chunks=[];
  let bytes=0;
  for await (const c of req) {
    bytes+=c.length;
    if (bytes>3_000_000) throw new Error('Choose a smaller CSV.');
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const server = http.createServer(async (req,res) => {
  function reply(status,data) {
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify(data));
  }
  try {
    const {pathname,searchParams} = new URL(req.url,origin);
    if (!await authorize(req,res,origin,pathname)) return;
    const route = req.method+' '+pathname;
    if (route==='GET /' || route==='GET /recorder') {
      const html = await fsp.readFile(path.join(root,'index.html'));
      return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(html);
    }
    if (route==='GET /api/status') return reply(200,{...state,ffmpeg:!!ffmpeg,canEdit:!!job});
    if (route==='GET /api/sample-csv') {
      const data=await fsp.readFile(sample);
      return res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8'}).end(data);
    }
    if (route==='POST /api/parse-csv') return reply(200,{songs:parseCsvRows(await read(req))});
    if (route==='POST /api/excel') {
      const {xlsx} = buildTracker(parseCsvRows(await read(req)));
      return res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}).end(xlsx);
    }
    if (route==='POST /api/stop') {
      active?.abort();
      return reply(200,{ok:true});
    }
    if (route==='POST /api/start' || route==='POST /api/edit') {
      const settings = JSON.parse(await read(req));
      if (active) return reply(409,{error:'A job is already running.'});
      if (!ffmpeg) throw new Error('Install FFmpeg or set FFMPEG_PATH.');
      editOptions(settings);
      if (route==='POST /api/edit') {
        if (!job) throw new Error('Record a master first.');
        state.failed=false;
        run(signal=>encode(job,settings,signal));
      } else {
        if (!['both','9:16','16:9'].includes(settings.format) ||
            !['','Gold','White','Ink','Glass'].includes(settings.treatment)) throw new Error('Choose a valid format and hook.');
        const songs = parseCsvRows(settings.csv);
        for (const song of songs) song.audioPath = muxSource(path.join(root,'audio'),song.audioFile);
        job=null;
        state={files:[]};
        run(signal=>record(songs,settings,signal));
      }
      return reply(202,{ok:true});
    }
    if (route==='GET /api/file' || route==='GET /api/zip') {
      if (!job?.output || state.jobId!==searchParams.get('job')) return reply(404,{error:'No matching export.'});
      const archive = pathname==='/api/zip';
      const name = archive ? 'gatekeep-reels.zip' : state.files[Number(searchParams.get('index'))]?.name;
      if (!name) return reply(404,{error:'Clip not found.'});
      const file = path.join(job.output,name);
      const {size} = await fsp.stat(file);
      const range = !archive && /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      const start = range ? Number(range[1]) : 0;
      const end = range && range[2] ? Math.min(size-1,Number(range[2])) : size-1;
      if (start>end) return res.writeHead(416,{'Content-Range':`bytes */${size}`}).end();
      res.writeHead(range ? 206 : 200,{
        'Content-Type':archive ? 'application/zip':'video/mp4','Content-Length':end-start+1,
        ...(archive ? {'Content-Disposition':'attachment; filename="gatekeep-reels.zip"'}:{'Accept-Ranges':'bytes'}),
        ...(range ? {'Content-Range':`bytes ${start}-${end}/${size}`}:{}),
      });
      const stream=fs.createReadStream(file,{start,end});
      res.once('close',()=>stream.destroy());
      stream.on('error',()=>res.destroy()).pipe(res);
      return;
    }
    reply(404,{error:'Not found.'});
  } catch (err) {
    reply(400,{error:err.message});
  }
});
server.listen(port,'127.0.0.1',()=>console.log('Gatekeep desktop studio · '+origin+'/recorder'));
