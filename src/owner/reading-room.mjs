// Delivered only after the server verifies the primary owner. The scene reads the lyric clock.
import incursionThumbnail from './incursion/thumbnail.webp';
const paper = 'marginalia';
const stack = 'afterimage';
const prose = [
  'The window held its square of light long after the street had emptied. Across the glass the branches moved almost imperceptibly. ',
  'Outside, a ribbon of rain gathered on the sill. Someone had left the curtains open to the pale afternoon. ',
  'There was a small crease in the paper where a finger had held the place. The ink was still dark along its edge. ',
  'From the landing came the sound of a door and then the quiet returned. A shadow stretched across the floorboards. ',
  'The last train disappeared beyond the bend. At the crossing a bicycle leaned against the rail, its wheel turning slowly. ',
  'She turned the page and watched a grain of dust travel the length of the margin. The morning had scarcely begun. ',
  'Along the pavement, pools of light broke into little pieces under the trees. By the corner someone had stopped to listen. ',
  'Nothing stirred in the courtyard. One by one the windows across the way took on the colour of the evening. ',
  'He held the letter up to the light. For a moment the marks on the other side came through like a second voice. ',
];
const sans = 'Archivo, "Arial Black", "SF Pro", system-ui, sans-serif';
const serif = '"Times New Roman", "Noto Serif", Georgia, serif';
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const mod = (n, size) => ((n % size) + size) % size;
const heavy = size => '900 ' + size + 'px ' + sans;
const slant = size => 'italic 900 ' + size + 'px ' + sans;

function pageWash(ctx, w, h) {
  const wash = ctx.createLinearGradient(0, 0, w, h);
  wash.addColorStop(0, '#ced6ef');
  wash.addColorStop(.47, '#e2e9fa');
  wash.addColorStop(1, '#dae2f3');
  return wash;
}
function stackWash(ctx, w, h) {
  ctx.save();
  ctx.scale(w, h);
  const wash = ctx.createRadialGradient(.51, .40, .07, .51, .37, .88);
  wash.addColorStop(0, '#d6d9f5');
  wash.addColorStop(.42, '#c6caee');
  wash.addColorStop(.66, '#a0a4c8');
  wash.addColorStop(.84, '#777b98');
  wash.addColorStop(1, '#56596c');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, 1, 1);
  const shade = ctx.createLinearGradient(0, 0, 0, 1);
  shade.addColorStop(0, '#23213e22');
  shade.addColorStop(.28, '#30334e00');
  shade.addColorStop(.72, '#22223800');
  shade.addColorStop(1, '#24283b9c');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 1, 1);
  ctx.restore();
}
function createBrush(canvas, lite) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const widths = new Map();
  const brush = {
    ctx, w: 0, h: 0, base: 0, back: null,
    width(font, value) {
      const key = font + '|' + value;
      if (!widths.has(key)) {
        if (widths.size > 2500) widths.clear();
        ctx.font = font;
        widths.set(key, ctx.measureText(value).width);
      }
      return widths.get(key);
    },
    resize(w, h, theme, ratio) {
      brush.w = w; brush.h = h;
      canvas.width = Math.max(1, Math.round(w * ratio));
      canvas.height = Math.max(1, Math.round(h * ratio));
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      widths.clear();
      brush.base = theme === paper ? Math.max(20, Math.min(h * .116, w * .112)) : Math.max(12, Math.min(w * .034, h * .061));
      const back = document.createElement('canvas');
      back.width = Math.max(1, Math.round(w / (lite ? 3 : 2)));
      back.height = Math.max(1, Math.round(h / (lite ? 3 : 2)));
      const bg = back.getContext('2d');
      if (theme === paper) {
        bg.fillStyle = pageWash(bg, back.width, back.height);
        bg.fillRect(0, 0, back.width, back.height);
      } else stackWash(bg, back.width, back.height);
      brush.back = back;
    },
    clear() {
      ctx.globalAlpha = 1;
      ctx.drawImage(brush.back, 0, 0, brush.w, brush.h);
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
    },
  };
  return brush;
}

function paragraph(brush, words, line, index, progress, camera, ease, smear) {
  const { ctx, w, h, base } = brush;
  const leading = base * 1.12;
  const baseline = h * .5 + base * .33;
  const face = heavy(base * .91);
  const gap = base * .22;
  const spans = [];
  let length = 0;
  for (const word of words) {
    const width = brush.width(face, word.text);
    spans.push({ x: length, width, text: word.text });
    length += width + gap;
  }
  const focus = spans[Math.max(0, index)];
  const nib = focus && index >= 0 ? focus.x + progress * focus.width : 0;
  const target = w * .47 - nib;
  const before = camera.x ?? target;
  camera.x = before + (target - before) * ease;
  const dx = camera.x;
  const half = Math.ceil(h / (2 * leading)) + 1;
  for (let row = -half; row <= half; row++) {
    const baselineY = baseline + row * leading;
    const font = (row < 0 && line % 3 !== 2 ? 'italic ' : '') + base + 'px ' + serif;
    const text = prose[mod(line * 3 + row, prose.length)];
    const repeat = brush.width(font, text);
    ctx.font = font;
    ctx.fillStyle = '#1b2533';
    if (row === 0) {
      const end = dx - base * .2;
      for (let x = end - repeat; x + repeat > 0; x -= repeat) {
        if (x < w) ctx.fillText(text, x, baselineY);
      }
      for (let x = dx + length; x < w; x += repeat) {
        if (x + repeat > 0) ctx.fillText(text, x, baselineY);
      }
      continue;
    }
    const shift = mod(dx + row * base * 3.73 + line * base * .61, repeat);
    for (let x = shift - repeat; x < w; x += repeat) {
      if (smear && Math.abs(before - dx) > 1) {
        ctx.globalAlpha = .13;
        ctx.fillText(text, x + clamp(before - dx, -9, 9), baselineY);
        ctx.globalAlpha = 1;
      }
      ctx.fillText(text, x, baselineY);
    }
  }
  ctx.font = face;
  const ink = () => {
    for (const span of spans) {
      const x = dx + span.x;
      if (x < w && x + span.width > 0) ctx.fillText(span.text, x, baseline);
    }
  };
  ctx.fillStyle = '#303717';
  ink();
  if (nib <= 0) return;
  // A continuous rounded highlighter stroke. Clip the second ink pass to its wet edge.
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(dx - .075 * base, baseline - .82 * base, nib + .15 * base, base * 1.04, base * .26);
  ctx.clip();
  ctx.fillStyle = '#cebb14';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#dbfa22';
  ink();
  ctx.restore();
}

function chunkRows(lines) {
  return lines.flatMap((line, number) => {
    const result = [];
    let current = [], chars = 0, offset = 0;
    for (const word of line) {
      if (current.length && (chars + word.text.length > 38 || current.length >= 8)) {
        result.push({ number, start: offset, words: current });
        offset += current.length; current = []; chars = 0;
      }
      current.push(word);
      chars += word.text.length + 1;
    }
    if (current.length) result.push({ number, start: offset, words: current });
    return result;
  });
}

function focusStack(brush, rows, activeRow, wordIndex, camera, ease, smears) {
  const { ctx, w, h, base } = brush;
  const spacing = base * 1.62;
  const centerY = h * .51;
  const oldRow = camera.row ?? activeRow;
  camera.row = oldRow + (activeRow - oldRow) * ease;
  const rowSpeed = Math.abs(camera.row - oldRow) * spacing;
  const current = rows[activeRow];
  for (let n = Math.max(0, Math.floor(camera.row) - 4); n < Math.min(rows.length, Math.ceil(camera.row) + 5); n++) {
    const row = rows[n];
    const distance = n - camera.row;
    const y = centerY + distance * spacing + Math.sign(distance) * Math.min(1, Math.abs(distance)) * base * .70;
    if (row === current) continue;
    const text = row.words.map(word => word.text).join(' ');
    const font = slant(base * .88);
    const width = Math.min(w * .65, brush.width(font, text));
    ctx.font = font;
    const x = w * .5 - width * .5;
    const alpha = clamp(1 - Math.max(0, Math.abs(distance) - 1.5) * .38, 0, .92);
    if (smears && distance < 0) {
      const trail = Math.min(base * .9, base * .16 + rowSpeed * 2 + base * .13 * Math.abs(distance));
      ctx.fillStyle = '#33365b';
      for (let i = 3; i > 0; i--) {
        ctx.globalAlpha = alpha * .12;
        ctx.fillText(text, x, y - i * trail / 3, w * .65);
      }
    }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#20213c';
    ctx.fillText(text, x, y, w * .65);
  }
  ctx.globalAlpha = 1;
  if (!current) return;
  const active = wordIndex - current.start;
  const items = current.words;
  const size = base * 1.98;
  const face = slant(size);
  const text = items[Math.max(0, active)]?.text || '';
  const aw = Math.min(w * .64, brush.width(face, text));
  const markWidth = aw + base * .30;
  camera.width = (camera.width ?? markWidth) + (markWidth - (camera.width ?? markWidth)) * ease;
  const markX = (w - camera.width) * .5;
  const y = centerY + (activeRow - camera.row) * spacing;
  ctx.font = slant(base * .84);
  ctx.fillStyle = '#171a33';
  const before = items.slice(Math.max(0, active - 3), Math.max(0, active)).map(i => i.text).join(' ');
  const after = items.slice(Math.max(0, active) + 1, Math.max(0, active) + 4).map(i => i.text).join(' ');
  const side = Math.min(w * .24, Math.max(0, markX - w * .03));
  ctx.textAlign = 'right';
  ctx.fillText(before, markX - base * .4, y, side);
  ctx.textAlign = 'left';
  ctx.fillText(after, w - markX + base * .4, y, side);
  if (active >= 0) {
    ctx.fillStyle = '#ecf312';
    ctx.fillRect(markX - base * .03, y - size * .77, camera.width + base * .06, size * .93);
  }
  ctx.fillStyle = active >= 0 ? '#1b27a3' : '#292b46';
  ctx.font = face;
  ctx.textAlign = 'center';
  ctx.fillText(text, w * .5, y, Math.max(1, camera.width - base * .16));
  ctx.textAlign = 'left';
}

const sample = 'Through the trees a little light was moving'.split(' ').map(text => ({ text }));
function thumb(id) {
  const canvas = document.createElement('canvas');
  const b = createBrush(canvas, false);
  b.resize(288, 162, id, 1);
  b.clear();
  if (id === paper) paragraph(b, sample, 0, 3, .8, {}, 1, false);
  else {
    const rows = chunkRows([sample.slice(0, 4), sample, sample.slice(3), sample.slice(1, 5)]);
    focusStack(b, rows, 1, 3, {}, 1, true);
  }
  return canvas.toDataURL('image/png');
}
export const themes = [
  { id: paper, name: 'Marginalia', thumbnail: thumb(paper) },
  { id: stack, name: 'Afterimage', thumbnail: thumb(stack) },
  { id: 'incursion', name: 'INCURSION', thumbnail: incursionThumbnail, live: true },
];

export function mount(canvas, theme, input) {
  const b = createBrush(canvas, input.lite);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let lyrics, duration, track, title, artist, lines = [], rows = [], rowStarts = [];
  let sampleMs = NaN, sampledAt = 0, displayed = 0, prior = 0, frame = 0, disposed = false, resized = true;
  let camera = {}, lastLine = -2;
  function wake() {
    if (!frame && !disposed && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function reset() { resized = true; wake(); }
  function draw(now) {
    frame = 0;
    if (disposed || document.hidden) return;
    const s = input.state();
    const dt = clamp(now - prior, 0, 80);
    prior = now;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const changed = lyrics !== s.lyrics || track !== s.currentTrack.id || duration !== s.durationMs ||
      title !== s.currentTrack.title || artist !== s.currentTrack.artist;
    if (changed) {
      lyrics = s.lyrics; track = s.currentTrack.id; duration = s.durationMs;
      title = s.currentTrack.title; artist = s.currentTrack.artist;
      lines = lyrics.map((l, i) => input.words(l, lyrics[i + 1]?.timeMs, duration));
      rows = chunkRows(lines);
      rowStarts = [];
      rows.forEach((row, n) => { if (row.start === 0) rowStarts[row.number] = n; });
    }
    let snap = changed || resized || motion.matches;
    if (resized || w !== b.w || h !== b.h) {
      b.resize(w, h, theme, Math.min(devicePixelRatio || 1, input.lite ? 1 : 2));
      resized = false;
    }
    const moving = s.isPlaying && !s.isBuffering;
    if (changed || !moving || s.currentTimeMs !== sampleMs) {
      snap ||= s.currentTimeMs < sampleMs - 80 || Math.abs(displayed - s.currentTimeMs) > 700;
      sampleMs = s.currentTimeMs;
      sampledAt = now;
    }
    displayed = sampleMs + (moving ? Math.min(220, now - sampledAt) : 0);
    const time = displayed + s.syncOffsetMs;
    const line = input.indexAt(lyrics, time);
    const words = lines[line];
    const idle = !words?.length;
    const sync = idle ? null : input.sync(words, time);
    // Anchor precisely after scrubbing. During playback, damp movement in elapsed milliseconds.
    if (snap || (theme === paper && line !== lastLine)) camera = {};
    const ease = snap || !moving ? 1 : 1 - Math.exp(-dt / (theme === paper ? 53 : 64));
    const trails = !input.lite && !motion.matches && moving;
    lastLine = line;
    b.clear();
    const word = sync?.activeWordIndex ?? -1;
    if (idle) {
      const intro = [{ text: title || 'Instrumental' }];
      if (theme === paper) paragraph(b, intro, 0, -1, 0, camera, 1, false);
      else focusStack(b, chunkRows([intro, [{ text: artist || '' }]]), 0, -1, camera, 1, false);
    } else if (theme === paper) {
      paragraph(b, words, line, word, sync.wordProgress, camera, ease, trails);
    } else {
      let row = rowStarts[line];
      while (rows[row + 1]?.number === line && rows[row + 1].start <= word) row++;
      focusStack(b, rows, row, word, camera, ease, trails);
    }
    if (moving) wake();
  }
  const resize = new ResizeObserver(reset);
  resize.observe(canvas);
  const off = input.subscribe((s, prev) => {
    if (s.currentTimeMs !== prev.currentTimeMs || s.isPlaying !== prev.isPlaying ||
        s.lyrics !== prev.lyrics || s.currentTrack !== prev.currentTrack || s.syncOffsetMs !== prev.syncOffsetMs ||
        s.isBuffering !== prev.isBuffering || s.durationMs !== prev.durationMs) wake();
  });
  const visibility = () => { if (document.hidden) { cancelAnimationFrame(frame); frame = 0; } else reset(); };
  motion.addEventListener('change', reset);
  document.addEventListener('visibilitychange', visibility);
  document.fonts?.ready.then(() => { if (!disposed) reset(); });
  wake();
  return () => {
    disposed = true;
    cancelAnimationFrame(frame); off(); resize.disconnect();
    motion.removeEventListener('change', reset);
    document.removeEventListener('visibilitychange', visibility);
  };
}
