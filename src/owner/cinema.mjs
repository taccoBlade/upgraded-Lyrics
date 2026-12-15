// Served only after an authenticated POST. Self-contained so no imports need
// global credentials. Frames, artwork, lyrics and audio stay on this device.
const W = 720, H = 1280;
const ink = '#f7f6f2';

function font(size, weight = 650) {
  return weight + ' ' + size + 'px "SF Pro", system-ui, sans-serif';
}

function layout(ctx, words) {
  for (let size = 62; size >= 22; size -= 4) {
    ctx.font = font(size);
    const rows = [[]];
    let width = 0;
    for (const word of words) {
      const w = Math.min(584, ctx.measureText(word.text).width);
      if (width && width + w > 584) {
        rows.push([]);
        width = 0;
      }
      rows.at(-1).push({ ...word, width: w });
      width += w + size * .24;
    }
    if (rows.length * size <= 240 || size === 22) return { rows, size };
  }
}

export function createScene(canvas, snapshot, timing) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas is unavailable.');
  const track = snapshot().currentTrack;
  const art = new Image();
  art.crossOrigin = 'anonymous';
  if (track.albumArt) art.src = track.albumArt;
  const stars = Array.from({ length: 72 }, (_, i) => ({
    x: (i * 173.53) % W, y: (i * 287.21) % H, radius: .8 + i % 4 * .35,
  }));
  let lastLine, text, raf;
  function draw() {
    const s = snapshot();
    const ms = s.currentTimeMs + s.syncOffsetMs;
    const t = ms / 1000;
    const line = s.lyrics[s.activeLineIndex];
    if (!text || line !== lastLine) {
      lastLine = line;
      const words = timing(line, s.lyrics[s.activeLineIndex + 1]?.timeMs, s.durationMs);
      text = layout(ctx, words.length ? words : [{ text: line?.text || track.title }]);
    }
    const accent = s.tint || s.currentTrack.palette?.[3] || '#ffd7a6';
    const base = s.currentTrack.palette?.[2] || '#60739c';
    ctx.fillStyle = '#060709';
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(360 + 90 * Math.sin(t * .48), 420, 10, 360, 460, 700);
    glow.addColorStop(0, base);
    glow.addColorStop(1, 'transparent');
    ctx.globalAlpha = .62;
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = accent;
    for (const [i, p] of stars.entries()) {
      ctx.globalAlpha = .45 + .35 * Math.sin(t * 1.5 + i);
      ctx.beginPath();
      ctx.arc(p.x + 8 * Math.sin(i + t), (p.y - t * 8 % H + H) % H, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = ink;
    ctx.font = font(23, 800);
    ctx.fillText('G A T E K E E P .', 360, 106);
    ctx.save();
    ctx.translate(360, 414);
    const radius = 173 + Math.sin(t * 1.7) * 4;
    for (let n = 0; n < 3; n++) {
      ctx.rotate(t * .12 + n);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = .55 - n * .12;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 244 + n * 9, 180 + n * 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.arc(360, 414, radius, 0, Math.PI * 2);
    ctx.clip();
    if (art.complete && art.naturalWidth) {
      const dim = Math.min(art.naturalWidth, art.naturalHeight);
      ctx.drawImage(art, (art.naturalWidth - dim) / 2, (art.naturalHeight - dim) / 2, dim, dim,
        360 - radius, 414 - radius, radius * 2, radius * 2);
    } else {
      ctx.fillStyle = '#13151f';
      ctx.fillRect(160, 214, 400, 400);
      for (let i = 8; i < 170; i += 6) {
        ctx.strokeStyle = i < 46 ? accent : '#343640';
        ctx.beginPath();
        ctx.arc(360, 414, i, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
    const { rows, size } = text;
    ctx.font = font(size);
    ctx.textAlign = 'left';
    const focus = rows.findIndex(row => row.some(w => w.startMs <= ms && w.endMs > ms));
    const visible = rows.slice(Math.max(0, focus - 3), Math.max(0, focus - 3) + 9);
    visible.forEach((row, i) => {
      const width = row.reduce((sum, w) => sum + w.width, 0) + size * .24 * (row.length - 1);
      let x = (W - width) / 2;
      const y = 830 + (i - (visible.length - 1) / 2) * size * 1.18;
      for (const w of row) {
        const active = w.startMs <= ms && w.endMs > ms;
        const progress = active ? (ms - w.startMs) / Math.max(1, w.endMs - w.startMs) : 0;
        ctx.globalAlpha = w.startMs > ms ? .5 : 1;
        ctx.fillStyle = active ? accent : ink;
        ctx.shadowColor = accent;
        ctx.shadowBlur = active ? 16 : 0;
        ctx.fillText(w.text, x, y - 6 * Math.sin(progress * Math.PI), 584);
        x += w.width + size * .24;
      }
    });
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.fillStyle = ink;
    ctx.font = font(30);
    ctx.fillText(track.title, 360, 1100, 570);
    ctx.font = font(24, 450);
    ctx.globalAlpha = .7;
    ctx.fillText(track.artist, 360, 1144, 560);
    ctx.globalAlpha = 1;
    ctx.fillStyle = accent;
    ctx.fillRect(90, 1206, Math.min(540, 540 * s.currentTimeMs / Math.max(1, s.durationMs)), 3);
  }
  let previous = -Infinity;
  function loop(now) {
    if (now - previous >= 31) { draw(); previous = now; }
    raf = requestAnimationFrame(loop);
  }
  loop(performance.now());
  return () => cancelAnimationFrame(raf);
}

export function record(canvas, audio, done, fail) {
  if (!canvas.captureStream || !window.MediaRecorder) throw new Error('Video capture is unavailable in this browser.');
  const stream = canvas.captureStream(30);
  let sink, timer, recorder, cancelled = false;
  const chunks = [];
  function release() {
    clearTimeout(timer);
    if (sink) { try { audio.disconnect(sink); } catch {} }
    stream.getTracks().forEach(t => t.stop());
  }
  try {
    if (audio) {
      sink = audio.context.createMediaStreamDestination();
      audio.connect(sink);
      stream.addTrack(sink.stream.getAudioTracks()[0]);
    }
    const mimeType = ['video/mp4', 'video/webm;codecs=vp8' + (audio ? ',opus' : ''), 'video/webm']
      .find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) throw new Error('No compatible video encoder.');
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4500000 });
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    recorder.onerror = () => {
      if (!cancelled) fail('Video encoding failed.');
      cancelled = true;
      release();
    };
    recorder.onstop = () => {
      release();
      if (cancelled) return;
      if (!chunks.length) return fail('No frames were recorded.');
      done(new Blob(chunks, { type: mimeType.split(';')[0] }));
    };
    recorder.start();
    timer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 15000);
  } catch (e) { release(); throw e; }
  return () => {
    cancelled = true;
    if (recorder.state !== 'inactive') recorder.stop();
    release();
  };
}
