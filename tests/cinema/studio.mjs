// Local-only browser fixture. No provider, user session, tab prompt or microphone.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { buildOwnerThemes } from '../../scripts/build-owner-themes.mjs';

await buildOwnerThemes();
const origin = 'http://localhost:34778';
const realTab = process.env.CINEMA_LIVE_TAB === '1';
const title = 'Gatekeep isolated fixture ' + process.pid;
const runtime = await build({
  stdin: {
    loader: 'tsx', resolveDir: process.cwd(),
    contents: `
      import { createRoot } from 'react-dom/client';
      import { OwnerCreative } from './src/components/owner/OwnerCreative';
      import { useCreative } from './src/components/owner/creativeAccess';
      import { useIdentity } from './src/lib/account/session';
      import { usePlayerStore } from './src/stores/usePlayerStore';
      import { OWNER_EMAIL } from './src/lib/account/ownerAuth';
      const user = { id: 'local-fixture', email: OWNER_EMAIL };
      window.fixture = {
        login: primary => {
          window.testUser = primary ? user : { ...user, email: 'other@example.com' };
          useIdentity.setState({ ready: true, user: window.testUser });
        },
        open: () => useCreative.setState({ panel: 'cinema' }),
        authorized: () => !!useCreative.getState().owner,
        snapshot: () => {
          const s = usePlayerStore.getState();
          return [s.isPlaying,s.isHudVisible,s.visualizerMode,s.currentTimeMs];
        },
        plays: 0,
        seekCount: 0,
        stale: false,
        jump: ms => usePlayerStore.setState({currentTimeMs:ms}),
      };
      usePlayerStore.setState({
        mode: 'demo', isPlaying: false, isBuffering: false, visualizerMode: 'constellation',
        currentTrack: { id: 'fixture', title: 'Night Drive', artist: 'Test Artist', durationMs: 48000 },
        currentTimeMs: 38000, durationMs: 48000, isHudVisible: true,
      });
      let last = performance.now();
      setInterval(() => {
        const s = usePlayerStore.getState(), now = performance.now();
        if (s.seekTarget !== null) {
          window.fixture.seekCount++;
          s.clearSeekTarget();
          if (window.fixture.stale) {
            window.fixture.stale=false;
            s.setCurrentTimeMs(38500);
          }
        } else if (s.isPlaying) s.setCurrentTimeMs(s.currentTimeMs + now - last);
        last = now;
      }, 16);
      let clicked = false;
      document.addEventListener('click', () => clicked = true, true);
      document.addEventListener('click', () => clicked = false);
      const requestTab = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
      Object.defineProperty(navigator.mediaDevices,'getDisplayMedia',{value: opts => {
        window.fixture.gesture = clicked;
        window.fixture.plays++;
        window.fixture.options = opts;
        if (window.realTab) {
          const ac = new AudioContext();
          const silence = ac.createConstantSource();
          silence.offset.value = 0;
          silence.connect(ac.destination);
          silence.start();
          return requestTab(opts).then(stream => {
            window.fixture.tracks=stream.getTracks();
            window.fixture.tabAudio=stream.getAudioTracks().length;
            return stream;
          });
        }
        const canvas = document.createElement('canvas');
        document.body.append(canvas);
        canvas.width = 640; canvas.height = 360;
        const ctx = canvas.getContext('2d');
        const stream = canvas.captureStream(30);
        const ac = new AudioContext();
        const audio = ac.createMediaStreamDestination();
        const source = ac.createConstantSource();
        source.offset.value = 0;
        source.connect(audio);
        source.start();
        void ac.resume();
        stream.addTrack(audio.stream.getAudioTracks()[0]);
        window.fixture.tracks = stream.getTracks();
        const t = setInterval(() => {
          ctx.fillStyle = 'rgb(' + Math.round(performance.now() % 255) + ',10,16)';
          ctx.fillRect(0, 0, 640, 360);
          if(stream.getVideoTracks()[0].readyState === 'ended') { clearInterval(t); void ac.close(); }
        }, 33);
        return Promise.resolve(stream);
      }});
      window.fixture.login(false);
      createRoot(document.getElementById('root')).render(<OwnerCreative />);
    `,
  },
  bundle: true, write: false, outdir: 'out', jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED': 'false' },
  banner: { js: 'window.process = {env:{}};' }, external: ['crypto'],
  loader: { '.css': 'local-css' },
  plugins: [{
    name: 'local-account-fixture',
    setup(api) {
      api.onLoad({filter: /[\\/]lib[\\/]account[\\/]client.ts$/}, async args => ({
        loader: 'ts',
        contents: fs.readFileSync(args.path, 'utf8').replace(/if \(!accountsEnabled\) throw .*?;\s*return \(client \?\?=/, `
          return {auth: {getSession: async () => ({data:{session:{user:window.testUser, access_token:'fixture'}}})}};
          return (client ??=`),
      }));
    },
  }],
});
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--autoplay-policy=no-user-gesture-required',
  ...(realTab ? ['--auto-select-tab-capture-source-by-title=' + title] : []),
] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error); });
  page.setDefaultTimeout(realTab ? 20000 : 8000);
  const globalCss = fs.readFileSync('src/app/globals.css','utf8').split('/* Gatekeep Cinema').at(-1).split('*/').slice(1).join('*/');
  await page.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType:'text/html', body:
      `<style>*{box-sizing:border-box}body{margin:0;background:#222;color:white}header,aside,footer{height:30px}${globalCss}</style>
      <main><header>Clock</header><aside aria-label="Playback dock">Dock</aside>
      <section id="lyrics-viewport"></section><div id="root"></div><footer>Footer</footer></main>` });
    if (url.pathname === '/api/owner/creative') {
      assert.equal(req.headers().authorization, 'Bearer fixture');
      if (req.method() === 'GET') return route.fulfill({ status:204, headers:{'X-Gatekeep-Creative':'v1'} });
      assert.equal(url.searchParams.get('asset'), 'studio');
      return route.fulfill({ path: 'src/owner/generated/studio.mjs', contentType:'text/javascript' });
    }
    if (url.pathname.startsWith('/themes/previews/')) return route.fulfill({path: 'public' + url.pathname});
    return route.abort();
  });
  await page.goto(origin);
  await page.evaluate(({title,realTab})=>{document.title=title;window.realTab=realTab;},{title,realTab});
  if (realTab) {
    await page.addStyleTag({content:'@keyframes move {from {left:1%}to {left:90%}}#lyrics-viewport{position:absolute;top:50%;width:60px;height:60px;background:#f3ede3;animation:move 2s alternate infinite}'});
    await page.evaluate(()=>{
      const start = MediaRecorder.prototype.start;
      MediaRecorder.prototype.start=function(...args){
        const info=window.encoderInfo={type:this.mimeType, frames:[], settings:this.stream.getVideoTracks()[0].getSettings()};
        this.addEventListener('dataavailable',e=>info.frames.push(e.data.size));
        return start.apply(this,args);
      };
    });
  }
  for (const asset of runtime.outputFiles) {
    if (asset.path.endsWith('.css')) await page.addStyleTag({ content: asset.text });
    if (asset.path.endsWith('.js')) await page.addScriptTag({ content: asset.text });
  }
  const button = name => page.getByRole('button', {name, exact:true});
  const tab = name => page.getByRole('tab', {name});
  const checkSize = async () => {
    const overflow = await page.locator('dialog, button, fieldset, [role=tabpanel]').evaluateAll(nodes =>
      nodes.filter(el => el.scrollWidth > el.clientWidth + 2).map(el => [el.tagName,el.textContent.slice(0,36),el.clientWidth,el.scrollWidth]));
    assert.deepEqual(overflow, []);
  };
  const shoot = async label => {
    if (!process.env.CINEMA_PROOF) return;
    await page.screenshot({path: 'scratch/cinema-' + label + '.png'});
  };
  await page.evaluate(() => window.fixture.open());
  assert.equal(await page.locator('dialog').count(), 0);
  await page.evaluate(() => window.fixture.login(true));
  await page.waitForFunction(() => window.fixture.authorized());
  await page.evaluate(() => window.fixture.open());
  await page.locator('dialog[open]').waitFor();
  await tab('Queue').click();
  const csv = Buffer.from('\uFEFFid,title,artist,start_sec,duration_sec,theme,ig_hook,ig_caption,ig_hashtags\r\n1,Night Drive,Test Artist,3,5.7,PUNK,CSV hook,"A line,\r\nanother",#one #two #three #four #five');
  const upload = () => page.locator('input[type=file]').setInputFiles({ name: 'test.csv', mimeType: 'text/csv', buffer: csv });
  await upload();
  await page.getByRole('checkbox').check();
  await upload();
  assert.ok(await page.getByRole('checkbox').isChecked());
  await tab('Record').click();
  assert.equal(await page.locator('select[aria-label="Hook presets"] option').count(), 51);
  assert.equal(await page.locator('select[aria-label="Font preset"] option').count(), 16);
  await button('Match Theme').click();
  assert.equal(await page.getByLabel('Font preset', {exact:true}).inputValue(), 'Street Marker');
  await page.getByLabel('Hook presets').selectOption({index:2});
  await page.getByLabel('Hook text').fill('wait till the chorus hits');
  await checkSize();
  await shoot('desktop');
  await page.setViewportSize({ width: 360, height: 740 });
  await button('Reels 9:16').click();
  await shoot('mobile');
  await checkSize();
  await tab('Promote').click();
  await checkSize();
  await shoot('promote');
  await tab('Queue').click();
  await checkSize();
  await shoot('queue');
  await button('Record selected').click();
  await page.getByText(/^CUE /).waitFor();
  assert.equal(await page.locator('dialog').count(), 0);
  assert.equal(await page.locator('header:visible, aside:visible, footer:visible').count(), 0);
  await button('Exit phone stage').waitFor();
  assert.equal(await page.evaluate(() => window.fixture.plays),0);
  assert.equal(await page.getByText('wait till the chorus hits').count(), 1);
  await page.waitForTimeout(750);
  await shoot('stage');
  assert.equal((await page.evaluate(() => window.fixture.snapshot()))[2], 'vandal');
  await page.getByText('wait till the chorus hits').waitFor({state:'detached'});
  await button('New take').waitFor();
  assert.deepEqual((await page.evaluate(() => window.fixture.snapshot())).slice(0,3),[false,true,'constellation']);
  await button('New take').click();
  await page.evaluate(() => { window.fixture.stale=true; window.fixture.seekCount=0; });
  await button('Start IG Stage').click();
  await page.waitForFunction(()=>window.fixture.seekCount===2);
  await page.getByText(/^CUE /).waitFor();
  await button('Cancel auto-cue').click();
  await button('YouTube 16:9').click();
  await button('POV White').click();
  await page.getByLabel('Hook presets').selectOption({index:3});
  await button('Start YouTube Stage').click();
  await page.getByText('Rotate phone to landscape').waitFor();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await button('Exit phone stage').waitFor();
  assert.equal(await page.evaluate(() => window.fixture.plays),0);
  await page.evaluate(() => window.fixture.jump(48000));
  await button('New take').click();
  await page.evaluate(() => window.fixture.jump(1000));
  await button('PC tab').click();
  await page.getByRole('switch', {name:'Auto-cue CSV'}).click();
  await button('Manual').click();
  await button('Record PC').click();
  await page.getByText(/^REC 0:03/).waitFor();
  assert.ok(await page.evaluate(() => window.fixture.gesture));
  assert.ok(await page.evaluate(() => window.fixture.tracks.every(t => t.readyState === 'live')));
  const downloaded = page.waitForEvent('download').catch(()=>null);
  await button('Stop recording').click();
  await button('Save again').or(page.getByRole('alert')).waitFor();
  if (realTab) console.log('Capture',await page.evaluate(()=>[window.encoderInfo,document.querySelector('[role=alert]')?.innerText]));
  assert.equal(await page.getByRole('alert').count(),0);
  const save = await downloaded;
  assert.ok(save);
  assert.match(save.suggestedFilename(), /^night-drive-stellar-youtube\.(mp4|webm)$/);
  if (process.env.CINEMA_PROOF) {
    await save.saveAs('scratch/' + save.suggestedFilename());
    await page.waitForTimeout(500);
    console.log(await page.locator('video').evaluate(el => [el.src,el.videoWidth,el.readyState,el.error?.message]));
  }
  assert.ok(await page.evaluate(() => window.fixture.tracks.every(t => t.readyState === 'ended')));
  if (realTab) {
    assert.equal(await page.evaluate(()=>window.fixture.tabAudio),1);
    await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
  } else await page.waitForFunction(() => document.querySelector('video')?.videoWidth === 640);
  assert.equal(await page.locator('video').evaluate(el => el.muted), false);
  await shoot('review');
  await button('New take').click();
  await page.getByRole('switch',{name:'Auto-download'}).click();
  await tab('Queue').click();
  const batchCsv = Buffer.from('id,title,artist,start_sec,duration_sec,theme\nA,Night Drive,Test Artist,0,1.8,VOID\nB,Night Drive,Test Artist,0,1.8,FLORA');
  await page.locator('input[type=file]').setInputFiles({name:'two.csv',mimeType:'text/csv',buffer:batchCsv});
  await button('Run remaining (2)').click();
  await button('Save clip').waitFor({timeout:15000});
  assert.equal(await page.evaluate(()=>window.fixture.plays),2);
  assert.equal(await page.getByText('Take 2 / 2').count(),1);
  await button('Prev').click();
  await page.getByText(/night-drive-void-youtube/).waitFor();
  await tab('Queue').click();
  assert.equal(await page.locator('input[type=checkbox]:checked').count(),2);
  await page.evaluate(() => window.fixture.login(false));
  await page.locator('dialog').waitFor({ state:'detached' });
  assert.deepEqual(errors, []);
  console.log('Cinema browser checks passed.', realTab ? 'Isolated Chrome tab with silent audio' : 'Simulated display stream, real Chrome encoder', save.suggestedFilename());
} finally {
  await browser.close();
}
