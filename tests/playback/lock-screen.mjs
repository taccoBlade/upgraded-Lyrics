// Exercise the real player, queue and media bridge without accounts or live providers.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

const bundle = await build({
  entryPoints: ['tests/playback/fixture.tsx'], bundle: true, write: false,
  jsx: 'automatic', external: ['crypto'], loader: { '.css': 'empty' },
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED': 'false' },
  banner: { js: 'window.process = {env:{}};' },
});
const browser = await chromium.launch({
  channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(12000);
  const audio = fs.readFileSync('public/demo/apatheia.mp3');
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== 'http://localhost:34777') return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<div id="app"></div>' });
    if (url.pathname === '/api/music') return route.fulfill({ json: {} });
    if (url.pathname !== '/api/music/stream') return route.abort();
    const range = request.headers().range?.match(/bytes=(\d+)-(\d*)/);
    const start = Number(range?.[1] || 0);
    const end = range?.[2] ? Number(range[2]) : audio.length - 1;
    return route.fulfill({
      contentType: 'audio/mpeg', body: audio.subarray(start, end + 1), status: range ? 206 : 200,
      headers: { 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + start + '-' + end + '/' + audio.length },
    });
  });
  await page.goto('http://localhost:34777/');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const read = () => page.evaluate(() => window.snapshot());
  const send = (action, detail) => page.evaluate(([name, value]) => {
    window.dispatchEvent(new CustomEvent('gatekeep-android-' + name, { detail: value }));
  }, [action, detail]);
  const advancing = async (video, after = 0) => {
    try {
      await page.waitForFunction(([video, after]) => {
        const s = window.snapshot();
        return s.id === 'ytmusic:' + video && s.src?.includes(video) && s.native.video === video &&
          s.native.playing && s.native.duration > 0 && s.time > after + 0.6 && s.ms > after * 1000;
      }, [video, after]);
    } catch (error) {
      console.error(await read(), errors);
      throw error;
    }
  };
  const first = 'Fixture0001', second = 'Fixture0002';
  await advancing(first);
  await page.evaluate(() => {
    window.gatekeepInBackground = true;
    window.dispatchEvent(new Event('gatekeep-playback-visibility'));
  });
  await advancing(first, (await read()).time);
  await send('pause');
  await page.waitForFunction(() => window.snapshot().paused && !window.snapshot().native.playing);
  const paused = await read();
  await page.waitForTimeout(500);
  assert.equal((await read()).time, paused.time, 'An explicit pause must hold while locked');
  await send('play');
  await advancing(first, paused.time);
  await send('seek', 12000);
  await advancing(first, 12);
  // Android extrapolates from the latest published position between periodic updates.
  await page.waitForFunction(() => window.snapshot().native.position >= 12000);
  await send('next');
  await advancing(second);
  await send('play');
  await advancing(second, (await read()).time);
  await send('seek', 0);
  await page.waitForFunction(() => window.snapshot().time < 2);
  await send('previous');
  await advancing(first);
  await send('previous');
  assert.equal((await read()).id, 'ytmusic:' + first, 'No demo before the first track');
  await send('next');
  await advancing(second);
  await send('next');
  await page.waitForFunction(() => !window.snapshot().playing);
  assert.equal((await read()).id, 'ytmusic:' + second, 'No demo after the last track');
  assert.deepEqual(errors, []);
  console.log('PASS Gatekeep background audio, pause/resume, seek, timeline and queue boundaries');

  await page.reload();
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await advancing(first);
  const endMs = Math.floor((await read()).duration * 1000);
  await send('seek', endMs - 6000);
  try {
    await page.waitForFunction(() => {
      const s = window.snapshot();
      return s.mix === 'EXECUTING' && s.activeStreams === 2 && s.effects.echo > 0.06;
    });
    const mix = await read();
    assert.ok(['drop_handover', 'echo_out'].includes(mix.strategy));
    assert.ok(mix.effects.bassCut <= -10 && mix.effects.highpass > 120);
    await send('pause');
    await page.waitForFunction(() => window.snapshot().activeStreams === 0 && window.snapshot().mix === 'IDLE');
    await page.waitForTimeout(500);
    assert.equal((await read()).activeStreams, 0, 'An interruption must stop both decks');
    await send('seek', endMs - 6000);
    await send('play');
    await advancing(second);
    const handoff = await read();
    assert.equal(handoff.transition, 'flow_mix');
    assert.equal(handoff.activeStreams, 1);
    assert.deepEqual(errors, []);
    console.log('PASS Gatekeep live two-deck DSP, interruption and seamless queue handoff');
  } catch (error) {
    console.error(await read(), errors);
    throw error;
  }

  for (const [genre, strategy] of [
    ['acoustic', 'velvet_blend'],
    ['reggae', 'dub_bridge'],
    ['house', 'breakdown_lift'],
    ['disco', 'sidechain_pulse'],
    ['drill', 'stutter_drop'],
    ['synthpop', 'filter_echo_wash'],
  ]) {
    await page.goto('http://localhost:34777/?genre=' + genre);
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await advancing(first);
    await send('seek', endMs - 6000);
    try {
      // Check the Web Audio signal and both live gains, not just the store's play flag.
      await page.waitForFunction(() => {
        const s = window.snapshot();
        return s.mix === 'EXECUTING' && s.activeStreams === 2 && s.progress > 0.3 &&
          s.frame?.outgoingGain > 0.05 && s.frame?.incomingGain > 0.05 && window.signalPeak() > 0.001;
      });
      const during = await read();
      assert.equal(during.strategy, strategy);
      assert.ok(during.frame.impactProgress > 0 && during.frame.impactProgress < 1);
      await advancing(second);
      const after = await read();
      assert.equal(after.transition, 'flow_mix');
      assert.equal(after.activeStreams, 1);
      assert.equal(after.mix, 'IDLE');
      await page.waitForFunction(() => window.signalPeak() > 0.001);
      assert.deepEqual(errors, []);
      console.log('PASS ' + strategy + ' automatic selection, live audio and single-stream handoff');
    } catch (error) {
      console.error(await read(), errors);
      throw error;
    }
  }
  await page.route('https://lrclib.net/api/get?**', route => route.fulfill({
    headers: { 'Access-Control-Allow-Origin': '*' },
    json: {
      trackName: 'Track 2 (Live)', artistName: 'Gatekeep test', duration: 120,
      syncedLyrics: '[00:32.00]First sung phrase\n[00:36.00]Second sung phrase',
    },
  }));
  await page.goto('http://localhost:34777/?genre=rap');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await advancing(first);
  await page.evaluate(time => window.setLastLine(time), endMs - 39000);
  await send('seek', endMs - 42000);
  try {
    await page.waitForFunction(() => {
      const s = window.snapshot();
      return s.mix === 'EXECUTING' && s.activeStreams === 2 && s.progress > 0.25 && window.signalPeak() > 0.001;
    });
    const early = await read();
    assert.ok(early.cueOut >= Math.round(endMs * 0.45) && early.cueOut <= endMs - 30000);
    assert.ok(early.cueIn >= 20000 && early.cueIn <= 30000);
    assert.ok(early.frame.incomingPositionMs > early.cueIn);
    assert.ok(early.time * 1000 < endMs - 25000);
    await advancing(second, 20);
    assert.equal((await read()).activeStreams, 1);
    assert.deepEqual(errors, []);
    console.log('PASS early lyric-guided handoff', { secondsLeft: (endMs - early.cueOut) / 1000, entry: early.cueIn / 1000 });
  } catch (error) {
    console.error(await read(), errors);
    throw error;
  }
} finally {
  await browser.close();
}
