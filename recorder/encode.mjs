import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import yazl from 'yazl';
import { buildTracker } from './tracker.mjs';

export function editOptions(values) {
  const settings = {};
  for (const name of ['trimIn', 'trimOut', 'fadeIn', 'fadeOut']) {
    const value = Number(values[name] ?? 0);
    if (!Number.isFinite(value) || value < 0 || value > 3600) throw new Error('Check ' + name);
    settings[name] = value;
  }
  return settings;
}

export function muxSource(dir, filename) {
  if (!filename) return '';
  if (!/^[^/\\:<>"|?*]+\.(mp3|wav|aiff|flac|m4a|ogg|opus|aac)$/i.test(filename)) {
    throw new Error('Use an audio filename inside recorder/audio.');
  }
  const fp = path.resolve(dir,filename);
  if (!fs.existsSync(fp) || path.dirname(fs.realpathSync(fp)) !== fs.realpathSync(dir) || !fs.statSync(fp).isFile()) {
    throw new Error('Missing audio in recorder/audio: ' + filename);
  }
  return fp;
}

export function sourceLengthMs(ffmpeg, file) {
  const probe = path.join(path.dirname(ffmpeg),process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
  const duration = Number(execFileSync(probe,[
    '-loglevel','error','-protocol_whitelist','file','-show_entries','format=duration','-of','csv=p=0',file,
  ],{windowsHide:true,encoding:'utf8',timeout:12000}));
  if (!Number.isFinite(duration) || duration<=0) throw new Error('Check the audio duration for '+path.basename(file));
  return Math.round(duration*1000);
}

export function runFfmpegCut(ffmpeg, input, output, cut, edit, signal) {
  const {trimIn,trimOut,fadeIn,fadeOut} = edit;
  const {cutStartSec,durationSec,songStartSec,audioFile,outW,outH,fps} = cut;
  const duration = durationSec - trimIn - trimOut;
  if (duration <= 0 || duration < fadeIn + fadeOut) throw new Error('Trims or fades exceed the clip length.');
  const args = ['-y','-nostdin','-loglevel','error','-ss',(cutStartSec+trimIn).toFixed(3),'-i',input];
  const vf = [`scale=${outW}:${outH}:flags=lanczos:out_range=tv:out_color_matrix=bt709`,'format=yuv420p'];
  const af = [];
  for (const [type,at,length] of [['in',0,fadeIn],['out',duration-fadeOut,fadeOut]]) {
    if (!length) continue;
    const filter = `fade=t=${type}:st=${at}:d=${length}`;
    vf.push(filter);
    af.push('a'+filter);
  }
  if (audioFile) {
    args.push('-ss',(songStartSec+trimIn).toFixed(3),'-protocol_whitelist','file','-i',audioFile,
      '-map','0:v:0','-map','1:a:0','-c:a','aac','-b:a','192k');
    if (af.length) args.push('-af',af.join(','));
  } else args.push('-map','0:v:0','-an');
  args.push('-t',duration.toFixed(3),'-vf',vf.join(','),'-color_range','tv','-r',String(fps),
    '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',
    '-c:v','libx264','-profile:v','high','-preset','fast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',output);
  return new Promise((resolve,reject) => {
    const proc = spawn(ffmpeg,args,{stdio:['ignore','ignore','pipe'],windowsHide:true,signal});
    let err = '';
    proc.stderr.on('data',data=>{err=(err+data).slice(-1400);});
    proc.once('error',reject);
    proc.once('close',code=>code === 0 ? resolve() : reject(new Error('FFmpeg failed. ' + err)));
  });
}

export async function exportBatch(dir, files, songs, edit) {
  const zip = new yazl.ZipFile();
  const {manifest,xlsx} = buildTracker(songs);
  await fs.promises.writeFile(path.join(dir,'content-tracker.xlsx'),xlsx);
  for (const file of files) zip.addFile(path.join(dir,file.name),file.name,{compress:false});
  zip.addBuffer(Buffer.from(manifest),'manifest.csv');
  zip.addBuffer(xlsx,'content-tracker.xlsx');
  zip.addBuffer(Buffer.from(JSON.stringify({edit,clips:files.map(f=>f.name)},null,2)),'edits.json');
  zip.on('error',err=>zip.outputStream.destroy(err));
  const stream = pipeline(zip.outputStream,fs.createWriteStream(path.join(dir,'gatekeep-reels.zip')));
  zip.end();
  await stream;
}
