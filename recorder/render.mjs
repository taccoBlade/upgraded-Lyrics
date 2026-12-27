import path from 'node:path';
import fs from 'node:fs/promises';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import { setTimeout as delay } from 'node:timers/promises';

export async function stageBundle() {
  const [layout, styles, assets] = await Promise.all([
    fs.readFile('src/app/layout.tsx','utf8'),
    fs.readFile('src/app/globals.css','utf8'),
    build({
      entryPoints: ['recorder/stage.tsx'], bundle:true, write:false, jsx:'automatic', outdir:'recorder/output',
      minify:true, loader:{'.css':'local-css','.jpg':'dataurl'}, define:{'process.env.NODE_ENV':'"production"'},
      external:['crypto','/fonts/*','/themes/*'], banner:{js:'window.process={env:{}};'},
    }),
  ]);
  const fonts = [...layout.matchAll(/'(https:\/\/fonts.googleapis.com\/css2[^']+)'/g)]
    .map(m=>`<link rel="stylesheet" href="${m[1]}">`).join('');
  const css = await postcss([tailwind('./tailwind.config.ts'),autoprefixer]).process(styles,{from:'src/app/globals.css'});
  return {
    '/': ['text/html', `<!doctype html><html data-cinema-recording="batch" class="dark"><head>
      <meta charset="utf-8">${fonts}<link rel="stylesheet" href="/stage.css">
      <style>:root{--font-sans:Arial,sans-serif;--font-mono:monospace}</style></head>
      <body class="text-white bg-black overflow-hidden"><div id="root"></div><div id="hook"></div><script src="/stage.js"></script></body></html>`],
    '/stage.js': ['text/javascript',assets.outputFiles.find(f=>f.path.endsWith('.js')).text],
    '/stage.css': ['text/css',css.css + '\n' + assets.outputFiles.find(f=>f.path.endsWith('.css')).text],
  };
}

export async function verifyGpu(browser) {
  const page = await browser.newPage();
  try {
    const name = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2',{failIfMajorPerformanceCaveat:true});
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      return info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    });
    if (!name || /swiftshader|llvmpipe|software|basic render|warp|virtualbox|softpipe/i.test(name)) {
      throw new Error('Hardware WebGL2 is unavailable. Enable hardware acceleration in Chrome.');
    }
    return name;
  } finally { await page.close(); }
}

export async function recordMaster({browser, assets, bundle, dir, format, songs, tracks, full, treatment, signal, progress}) {
  const landscape = format === '16:9';
  const tag = landscape ? '16x9' : '9x16';
  const viewport = landscape ? {width:1920,height:1080} : {width:1080,height:1920};
  const context = await browser.newContext({
    viewport, recordVideo:{dir:path.join(dir,'masters'),size:viewport}, colorScheme:'dark',
  });
  const cuts = [];
  try {
    const page = await context.newPage();
    const video = page.video();
    const zero = performance.now();
    let renderError;
    page.on('pageerror',err=>{renderError=err;});
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (['fonts.googleapis.com','fonts.gstatic.com'].includes(url.hostname)) return route.continue();
      if (url.origin !== 'https://gatekeep.capture') return route.abort();
      const local = bundle[url.pathname];
      if (local) return route.fulfill({contentType:local[0],body:local[1]});
      if (url.pathname.startsWith('/api/')) return route.fulfill({json:{}});
      const base = url.pathname.startsWith('/assets/') ? assets : path.resolve('public');
      const fp = path.resolve(base, '.' + decodeURIComponent(base===assets ? url.pathname.slice(7) : url.pathname));
      if (fp.startsWith(base+path.sep) && /\.(png|jpg|jpeg|webp|svg|woff2?|ttf|otf|mp4)$/i.test(fp)) {
        try { return await route.fulfill({path:fp}); } catch { /* Optional artwork. */ }
      }
      return route.fulfill({status:404,body:''});
    });
    await page.goto('https://gatekeep.capture/',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.batchStage !== undefined);
    for (let i=0; i<songs.length; i++) {
      signal.throwIfAborted();
      const song = songs[i];
      const track = tracks[i];
      const whole = landscape && full;
      const songStartSec = whole ? 0 : song.startSec;
      const durationSec = whole ? track.durationMs / 1000 : song.durationSec;
      const startMs = Math.round(songStartSec*1000);
      await page.evaluate(([data,theme,ms])=>window.batchStage.load(data,theme,ms), [track,song.themeId,startMs]);
      await page.evaluate(async () => { await document.fonts.ready; });
      await delay(850,undefined,{signal});
      const start = performance.now();
      await page.evaluate(([ms,text,style])=>window.batchStage.start(ms,text,style), [startMs,treatment ? song.hook : '',treatment]);
      cuts.push({
        id:song.id, tag, cutStartSec:(start-zero)/1000, durationSec, songStartSec,
        audioFile:song.audioPath, outW:viewport.width, outH:viewport.height,
      });
      let spraying = false;
      while (!signal.aborted) {
        if (renderError) throw renderError;
        const sec = (performance.now()-start)/1000;
        if (sec>=durationSec) break;
        if (song.spray && song.themeId === 'vandal' && sec>1 && sec<3) {
          await page.mouse.move(viewport.width*(.15+.35*(sec-1)),viewport.height*(.62+Math.sin(sec*4)*.04));
          if (!spraying) {await page.mouse.down(); spraying=true;}
        } else if (spraying) {await page.mouse.up(); spraying=false;}
        progress(i,sec/durationSec);
        await delay(40,undefined,{signal});
      }
      if (spraying) await page.mouse.up();
    }
    await delay(400,undefined,{signal});
    const file = await video.path();
    return cuts.map(c=>({...c,file}));
  } finally {
    await context.close();
  }
}
