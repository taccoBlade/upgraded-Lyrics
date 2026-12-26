// Served only after an authenticated POST. Self-contained so no imports need
// global credentials. Captures the active visual theme (canvases, artwork, and lyrics).
const W = 720, H = 1280;

const THEME_PALETTES = {
  constellation: { bg: '#000000', ink: '#f7f6f2', accent: '#ffd7a6', font: '600 32px "SF Pro", system-ui, sans-serif' },
  'thermal-flir': { bg: '#02021A', ink: '#ffffff', accent: '#ff7800', font: '800 38px Rajdhani, "SF Pro", system-ui, sans-serif' },
  'type-garden': { bg: '#030304', ink: '#f6efe4', accent: '#e7c6a0', font: '700 34px "Cormorant Garamond", Georgia, serif' },
  overworld: { bg: '#060c18', ink: '#f8fafc', accent: '#7dd3fc', font: '700 34px "SF Pro", system-ui, sans-serif' },
  'depth-flow': { bg: '#050508', ink: '#ffffff', accent: '#e2e8f0', font: '800 38px "SF Pro", system-ui, sans-serif' },
  void: { bg: '#000000', ink: '#f5f5f5', accent: '#cbd5e1', font: '600 34px "Grenze", Georgia, serif' },
  'swiss-editorial': { bg: '#060606', ink: '#ffffff', accent: '#ff3b30', font: '900 38px "Helvetica Neue", Arial, sans-serif' },
  'js-terminal': { bg: '#05070B', ink: '#e2e8f0', accent: '#00ff66', font: '600 28px "JetBrains Mono", monospace' },
  'xerox-89': { bg: '#c9b69a', ink: '#30241f', accent: '#893e38', font: '500 30px "Courier New", monospace' },
  'spotify-card-3d': { bg: '#050608', ink: '#ffffff', accent: '#f3ede3', font: '700 34px "SF Pro", system-ui, sans-serif' },
  unsent: { bg: '#06080f', ink: '#f8fafc', accent: '#60a5fa', font: '600 30px -apple-system, system-ui, sans-serif' },
  vandal: { bg: '#0A0A0C', ink: '#EDE8DD', accent: '#FF1683', font: 'italic 900 38px Archivo, "Arial Black", sans-serif' },
};

function makeFont(size, weight = 650, family = '"SF Pro", system-ui, sans-serif') {
  return `${weight} ${size}px ${family}`;
}

function createArtLoader() {
  let cachedUrl = '';
  let cachedImg = null;
  let cachedClean = false;
  const probeCanvas = document.createElement('canvas');
  probeCanvas.width = 1;
  probeCanvas.height = 1;
  const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });

  return function getSafeArt(url) {
    if (!url) {
      cachedUrl = '';
      cachedImg = null;
      cachedClean = false;
      return null;
    }
    if (url !== cachedUrl) {
      cachedUrl = url;
      cachedClean = false;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cachedUrl !== url || !probeCtx) return;
        try {
          probeCtx.clearRect(0, 0, 1, 1);
          probeCtx.drawImage(img, 0, 0, 1, 1);
          probeCtx.getImageData(0, 0, 1, 1);
          cachedClean = img.naturalWidth > 0;
        } catch {
          cachedClean = false;
        }
      };
      img.onerror = () => {
        if (cachedUrl === url) cachedClean = false;
      };
      img.src = url;
      cachedImg = img;
    }
    return cachedClean && cachedImg?.complete && cachedImg.naturalWidth > 0 ? cachedImg : null;
  };
}

function isElementSafeToDraw(el) {
  const probe = document.createElement('canvas');
  probe.width = 1;
  probe.height = 1;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  try {
    ctx.drawImage(el, 0, 0, 1, 1);
    ctx.getImageData(0, 0, 1, 1);
    return true;
  } catch {
    return false;
  }
}

function drawCover(ctx, source, sw, sh, dx = 0, dy = 0, dw = W, dh = H) {
  if (!sw || !sh) return;
  const scale = Math.max(dw / sw, dh / sh);
  const w = sw * scale;
  const h = sh * scale;
  ctx.drawImage(source, dx + (dw - w) / 2, dy + (dh - h) / 2, w, h);
}

function drawContain(ctx, source, sw, sh, dx = 0, dy = 0, dw = W, dh = H) {
  if (!sw || !sh) return { x: dx, y: dy, w: dw, h: dh, scale: 1 };
  const scale = Math.min(dw / sw, dh / sh);
  const w = sw * scale;
  const h = sh * scale;
  const x = dx + (dw - w) / 2;
  const y = dy + (dh - h) / 2;
  ctx.drawImage(source, x, y, w, h);
  return { x, y, w, h, scale };
}

function layoutWords(ctx, words, fontSpec, maxWidth = 584) {
  for (let size = 56; size >= 22; size -= 4) {
    ctx.font = fontSpec(size);
    const rows = [[]];
    let width = 0;
    for (const word of words) {
      const w = Math.min(maxWidth, ctx.measureText(word.text).width);
      if (width && width + w > maxWidth) {
        rows.push([]);
        width = 0;
      }
      rows.at(-1).push({ ...word, width: w });
      width += w + size * 0.24;
    }
    if (rows.length * size <= 280 || size === 22) return { rows, size };
  }
  return { rows: [], size: 22 };
}

function drawRoundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function createScene(canvas, snapshot, timing) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas is unavailable.');

  const getSafeArt = createArtLoader();
  const maskedArtCanvas = document.createElement('canvas');
  maskedArtCanvas.width = 560;
  maskedArtCanvas.height = 560;
  const maskedArtCtx = maskedArtCanvas.getContext('2d');

  const stars = Array.from({ length: 64 }, (_, i) => ({
    x: ((i * 173.53) % W),
    y: ((i * 287.21) % H),
    r: 0.75 + (i % 4) * 0.35,
  }));

  let lastTrackId = '';
  let lastLine = null;
  let lastMode = '';
  let cachedTextLayout = null;
  let raf = 0;

  function drawThemeBackdrop(mode, s, art, t) {
    const track = s.currentTrack;
    const palette = track.palette || ['#05050A', '#1E1B4B', '#50578C', '#E6D6BA'];
    const themeMeta = THEME_PALETTES[mode] || THEME_PALETTES.constellation;

    ctx.fillStyle = themeMeta.bg;
    ctx.fillRect(0, 0, W, H);

    if (mode === 'constellation') {
      const grad = ctx.createRadialGradient(W * 0.5, H * 0.5, 16, W * 0.5, H * 0.5, 620);
      grad.addColorStop(0, palette[1] || '#1e1b4b');
      grad.addColorStop(0.72, '#06080d');
      grad.addColorStop(1, '#020305');
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;

      if (art && maskedArtCtx) {
        const mw = maskedArtCanvas.width;
        const mh = maskedArtCanvas.height;
        const dim = Math.min(art.naturalWidth, art.naturalHeight);
        maskedArtCtx.globalCompositeOperation = 'source-over';
        maskedArtCtx.clearRect(0, 0, mw, mh);
        maskedArtCtx.drawImage(art, (art.naturalWidth - dim) / 2, (art.naturalHeight - dim) / 2, dim, dim, 0, 0, mw, mh);
        maskedArtCtx.globalCompositeOperation = 'destination-in';
        const fade = maskedArtCtx.createRadialGradient(mw / 2, mh / 2, mw * 0.14, mw / 2, mh / 2, mw * 0.48);
        fade.addColorStop(0, 'rgba(0,0,0,1)');
        fade.addColorStop(0.55, 'rgba(0,0,0,0.45)');
        fade.addColorStop(1, 'rgba(0,0,0,0)');
        maskedArtCtx.fillStyle = fade;
        maskedArtCtx.fillRect(0, 0, mw, mh);
        ctx.globalAlpha = 0.35;
        ctx.drawImage(maskedArtCanvas, (W - 560) / 2, (H - 560) / 2, 560, 560);
        ctx.globalAlpha = 1;
      }

      ctx.fillStyle = themeMeta.accent;
      for (const [i, star] of stars.entries()) {
        ctx.globalAlpha = 0.25 + 0.25 * Math.sin(t * 1.4 + i);
        ctx.beginPath();
        ctx.arc(star.x, (star.y - ((t * 5) % H) + H) % H, star.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      return;
    }

    if (mode === 'depth-flow') {
      if (art) {
        ctx.save();
        ctx.filter = 'blur(38px) saturate(135%) brightness(0.76)';
        drawCover(ctx, art, art.naturalWidth, art.naturalHeight);
        ctx.restore();
      } else {
        const g = ctx.createRadialGradient(W * 0.4, H * 0.34, 10, W * 0.4, H * 0.34, 650);
        g.addColorStop(0, palette[1] || '#1e1b4b');
        g.addColorStop(0.45, palette[2] || '#50578c');
        g.addColorStop(1, '#050508');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      if (art) {
        ctx.save();
        drawRoundRect(ctx, 170, 170, 380, 380, 22);
        ctx.clip();
        drawCover(ctx, art, art.naturalWidth, art.naturalHeight, 170, 170, 380, 380);
        ctx.restore();
      }
      const scrim = ctx.createLinearGradient(0, 420, 0, H);
      scrim.addColorStop(0, 'rgba(5,5,8,0)');
      scrim.addColorStop(0.45, 'rgba(5,5,8,0.68)');
      scrim.addColorStop(1, 'rgba(5,5,8,0.92)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 420, W, H - 420);
      return;
    }

    if (mode === 'void') {
      if (art) {
        ctx.save();
        drawRoundRect(ctx, 110, 330, 500, 500, 28);
        ctx.clip();
        ctx.globalAlpha = 0.46;
        ctx.filter = 'grayscale(100%) blur(1.5px)';
        drawCover(ctx, art, art.naturalWidth, art.naturalHeight, 110, 330, 500, 500);
        ctx.restore();
        const eclipse = ctx.createRadialGradient(W / 2, 580, 60, W / 2, 580, 270);
        eclipse.addColorStop(0, 'rgba(0,0,0,0.08)');
        eclipse.addColorStop(0.68, 'rgba(0,0,0,0.52)');
        eclipse.addColorStop(1, '#000000');
        ctx.fillStyle = eclipse;
        ctx.fillRect(100, 320, 520, 520);
      }
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.25;
      for (const [px, py, r] of [[130, 255, 2], [160, 870, 2], [600, 410, 3], [520, 970, 2]]) {
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      return;
    }

    if (mode === 'swiss-editorial') {
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 1;
      for (let x = W / 12; x < W; x += W / 12) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      }
      for (let y = 80; y < H; y += 80) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }
      ctx.fillStyle = '#ff3b30';
      ctx.fillRect(54, 112, 16, 16);
      ctx.fillStyle = '#ffffff';
      ctx.font = makeFont(14, 800);
      ctx.textAlign = 'left';
      ctx.fillText('SWISS GRAPHIC TYPOGRAPHY', 82, 120);
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(54, 146, W - 108, 2);
      if (art) {
        ctx.save();
        drawRoundRect(ctx, W - 196, 180, 142, 142, 6);
        ctx.clip();
        drawCover(ctx, art, art.naturalWidth, art.naturalHeight, W - 196, 180, 142, 142);
        ctx.restore();
      }
      return;
    }

    if (mode === 'js-terminal') {
      const glow = ctx.createRadialGradient(W / 2, H * 0.25, 10, W / 2, H * 0.25, 420);
      glow.addColorStop(0, 'rgba(0,255,102,0.12)');
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1.5);
      ctx.fillStyle = '#00ff66';
      ctx.font = makeFont(15, 700, 'monospace');
      ctx.textAlign = 'left';
      ctx.fillText(`> stream://gatekeep/${(track.title || 'active').toLowerCase().replace(/\s+/g, '-')}`, 48, 130, W - 96);
      return;
    }

    if (mode === 'xerox-89') {
      const lamp = ctx.createRadialGradient(W / 2, H * 0.45, 90, W / 2, H * 0.45, 580);
      lamp.addColorStop(0, 'rgba(255,250,240,0.25)');
      lamp.addColorStop(1, 'rgba(56,42,30,0.24)');
      ctx.fillStyle = lamp;
      ctx.fillRect(0, 0, W, H);
      if (art) {
        ctx.save();
        ctx.fillStyle = '#f5f2eb';
        ctx.fillRect(58, 130, 176, 198);
        ctx.filter = 'grayscale(100%) contrast(140%)';
        drawCover(ctx, art, art.naturalWidth, art.naturalHeight, 70, 142, 152, 152);
        ctx.restore();
      }
      ctx.fillStyle = '#893e38';
      ctx.font = makeFont(13, 600, 'monospace');
      ctx.textAlign = 'left';
      ctx.fillText(`35 MM / FRAME ${String(Math.max(1, s.activeLineIndex + 1)).padStart(2, '0')}`, 58, 355);
      return;
    }

    if (mode === 'spotify-card-3d' || mode === 'unsent' || mode === 'type-garden') {
      const glow = ctx.createRadialGradient(W / 2, 420, 20, W / 2, 460, 560);
      glow.addColorStop(0, mode === 'unsent' ? 'rgba(18, 42, 92, 0.48)' : (palette[1] || '#1e1b4b'));
      glow.addColorStop(1, 'transparent');
      ctx.globalAlpha = mode === 'type-garden' ? 0.4 : 0.72;
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      if (art && mode === 'spotify-card-3d') {
        ctx.save();
        drawRoundRect(ctx, 180, 220, 360, 360, 16);
        ctx.clip();
        drawCover(ctx, art, art.naturalWidth, art.naturalHeight, 180, 220, 360, 360);
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.lineWidth = 2;
        drawRoundRect(ctx, 180, 220, 360, 360, 16);
        ctx.stroke();
      } else if (art && mode === 'type-garden') {
        ctx.save();
        ctx.globalAlpha = 0.22;
        drawRoundRect(ctx, 110, 280, 500, 500, 24);
        ctx.clip();
        drawCover(ctx, art, art.naturalWidth, art.naturalHeight, 110, 280, 500, 500);
        ctx.restore();
      }
    }
  }

  function drawStageMediaLayers(stageRoot, mode, s, art, t) {
    if (!stageRoot) return { drewCanvasLyrics: false, mappedRect: null };
    let drewCanvasLyrics = false;
    let mappedRect = null;

    if (mode === 'overworld') {
      const video = stageRoot.querySelector('video');
      if (video && video.readyState >= 2 && video.videoWidth > 0 && isElementSafeToDraw(video)) {
        try {
          drawCover(ctx, video, video.videoWidth, video.videoHeight);
        } catch {}
      }
    }

    const canvases = Array.from(stageRoot.querySelectorAll('canvas'));
    for (const c of canvases) {
      const rect = c.getBoundingClientRect();
      if (c.width < 4 || c.height < 4 || rect.width < 8 || rect.height < 8) continue;
      if (!isElementSafeToDraw(c)) continue;
      const fillFrame = mode === 'thermal-flir' || mode === 'overworld' || rect.width <= rect.height * 1.05;
      try {
        if (fillFrame) {
          drawCover(ctx, c, c.width, c.height);
          mappedRect = { x: 0, y: 0, w: W, h: H, srcW: rect.width, srcH: rect.height };
        } else {
          const fit = drawContain(ctx, c, c.width, c.height, 0, 120, W, H - 280);
          mappedRect = { ...fit, srcW: rect.width, srcH: rect.height };
        }
        if (mode === 'constellation' || mode === 'type-garden' || stageRoot.querySelector(':scope > div > canvas') === c) {
          drewCanvasLyrics = true;
        }
      } catch {}
    }

    if (mode === 'thermal-flir') {
      // Composite FLIR's cyan radiometric anomaly corner artwork + reticle + laser
      const boxSize = 188;
      const bx = W - boxSize - 44;
      const by = 132;
      if (art) {
        ctx.save();
        drawRoundRect(ctx, bx, by, boxSize, boxSize, 16);
        ctx.clip();
        ctx.filter = 'invert(1) hue-rotate(185deg) contrast(175%) saturate(150%)';
        drawCover(ctx, art, art.naturalWidth, art.naturalHeight, bx, by, boxSize, boxSize);
        ctx.restore();
      }
      ctx.save();
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(bx + boxSize / 2, by + boxSize / 2, 18, 0, Math.PI * 2);
      ctx.stroke();
      const scanY = by + (((t * 0.45) % 1) * boxSize);
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.78)';
      ctx.beginPath();
      ctx.moveTo(bx + 8, scanY);
      ctx.lineTo(bx + boxSize - 8, scanY);
      ctx.stroke();
      ctx.restore();
    }

    return { drewCanvasLyrics, mappedRect };
  }

  function drawDomWordsOrFallback(stageRoot, mode, s, ms, drewCanvasLyrics) {
    if (mode === 'type-garden' && drewCanvasLyrics) return;

    // For Constellation, check only if mobile capsule [data-lyric-word] overlay is mounted; otherwise ConstellationCanvas already drew all words.
    if (mode === 'constellation' && drewCanvasLyrics) {
      const capsuleWords = Array.from(stageRoot?.querySelectorAll('[data-lyric-word]') || []);
      if (capsuleWords.length > 0) {
        drawBottomCapsule(capsuleWords);
      }
      return;
    }

    const wordEls = stageRoot ? Array.from(stageRoot.querySelectorAll('[data-lyric-word]')) : [];
    const themeMeta = THEME_PALETTES[mode] || THEME_PALETTES.constellation;
    const track = s.currentTrack;

    if (mode === 'unsent' && stageRoot) {
      const bubbles = Array.from(stageRoot.querySelectorAll('[class*="bubble"], [class*="message"]'))
        .filter((el) => el.textContent?.trim() && el.getBoundingClientRect().height > 12)
        .slice(-5);
      if (bubbles.length > 0) {
        let y = 320;
        for (const bubble of bubbles) {
          const cs = getComputedStyle(bubble);
          const text = bubble.textContent.trim();
          const alignRight = bubble.getBoundingClientRect().left > window.innerWidth * 0.35;
          ctx.font = makeFont(26, 500, themeMeta.font.split('px ')[1] || 'system-ui');
          const lines = wrapText(ctx, text, 450);
          const boxH = lines.length * 36 + 26;
          const boxW = Math.min(510, Math.max(120, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 44));
          const x = alignRight ? W - 54 - boxW : 54;
          ctx.fillStyle = cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? cs.backgroundColor : (alignRight ? '#0a84ff' : '#262833');
          drawRoundRect(ctx, x, y, boxW, boxH, 22);
          ctx.fill();
          ctx.fillStyle = cs.color || '#ffffff';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          lines.forEach((ln, idx) => ctx.fillText(ln, x + 22, y + 28 + idx * 36, 466));
          y += boxH + 18;
        }
        return;
      }
    }

    const line = s.lyrics[s.activeLineIndex];
    if (track.id !== lastTrackId || line !== lastLine || mode !== lastMode) {
      lastTrackId = track.id;
      lastLine = line;
      lastMode = mode;
      const words = wordEls.length > 0
        ? wordEls.map((el, i) => ({
            text: el.textContent?.trim() || '',
            active: el.getAttribute('data-lyric-word') === 'true',
            startMs: 0,
            endMs: 1,
            idx: i,
          }))
        : timing(line, s.lyrics[s.activeLineIndex + 1]?.timeMs, s.durationMs);
      cachedTextLayout = layoutWords(
        ctx,
        words.length ? words : [{ text: line?.text || track.title || 'Gatekeep', startMs: 0, endMs: 1 }],
        (sz) => makeFont(sz, mode === 'swiss-editorial' ? 850 : mode === 'thermal-flir' ? 800 : 650, themeMeta.font.split('px ')[1] || 'system-ui')
      );
    }

    const domActiveIdx = wordEls.findIndex((el) => el.getAttribute('data-lyric-word') === 'true');
    const prevLine = s.activeLineIndex > 0 ? s.lyrics[s.activeLineIndex - 1]?.text : '';

    if (prevLine) {
      ctx.save();
      ctx.fillStyle = themeMeta.ink;
      ctx.globalAlpha = mode === 'xerox-89' ? 0.55 : 0.35;
      ctx.font = makeFont(20, 500, themeMeta.font.split('px ')[1] || 'system-ui');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(mode === 'thermal-flir' || mode === 'swiss-editorial' ? prevLine.toUpperCase() : prevLine, W / 2, 540, 560);
      ctx.restore();
    }

    const { rows, size } = cachedTextLayout || { rows: [], size: 32 };
    const fontFamily = themeMeta.font.split('px ')[1] || 'system-ui';
    ctx.font = makeFont(size, mode === 'swiss-editorial' ? 850 : mode === 'thermal-flir' ? 800 : 650, fontFamily);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const centerY = mode === 'spotify-card-3d' ? 760 : 720;

    let wordCursor = 0;
    rows.forEach((row, rIdx) => {
      const rowWidth = row.reduce((sum, w) => sum + w.width, 0) + size * 0.24 * Math.max(0, row.length - 1);
      let x = (W - rowWidth) / 2;
      const y = centerY + (rIdx - (rows.length - 1) / 2) * size * 1.24;
      for (const w of row) {
        const isDomMode = domActiveIdx >= 0;
        const active = isDomMode ? wordCursor === domActiveIdx : (w.startMs <= ms && w.endMs > ms);
        const past = isDomMode ? wordCursor < domActiveIdx : (w.endMs <= ms);
        ctx.save();
        ctx.globalAlpha = active ? 1 : past ? 0.86 : 0.48;
        if (mode === 'thermal-flir') {
          ctx.fillStyle = active ? '#ffffff' : past ? '#ffde38' : '#c026d3';
          if (active) { ctx.shadowColor = '#ff7800'; ctx.shadowBlur = 22; }
        } else if (mode === 'swiss-editorial') {
          ctx.fillStyle = active ? '#ff3b30' : '#ffffff';
        } else if (mode === 'js-terminal') {
          ctx.fillStyle = active ? '#00ff66' : past ? '#86efac' : '#64748b';
          if (active) { ctx.shadowColor = '#00ff66'; ctx.shadowBlur = 14; }
        } else if (mode === 'xerox-89') {
          ctx.fillStyle = active ? '#893e38' : '#30241f';
        } else {
          ctx.fillStyle = active ? themeMeta.accent : themeMeta.ink;
          if (active) { ctx.shadowColor = themeMeta.accent; ctx.shadowBlur = 16; }
        }
        const label = mode === 'thermal-flir' || mode === 'swiss-editorial' ? w.text.toUpperCase() : w.text;
        ctx.fillText(label, x, y, 584);
        ctx.restore();
        x += w.width + size * 0.24;
        wordCursor++;
      }
    });
  }

  function drawBottomCapsule(capsuleWords) {
    const lineText = capsuleWords.map((el) => el.textContent?.trim()).filter(Boolean).join(' ');
    if (!lineText) return;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 12, 22, 0.72)';
    drawRoundRect(ctx, 56, 955, W - 112, 64, 32);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = makeFont(24, 600);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lineText, W / 2, 987, W - 150);
    ctx.restore();
  }

  function wrapText(context, text, maxW) {
    const words = text.split(/\s+/);
    const lines = [''];
    for (const w of words) {
      const test = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${w}` : w;
      if (context.measureText(test).width > maxW && lines[lines.length - 1]) lines.push(w);
      else lines[lines.length - 1] = test;
    }
    return lines;
  }

  function draw() {
    const s = snapshot();
    const ms = s.currentTimeMs + s.syncOffsetMs;
    const t = ms / 1000;
    const stageRoot = document.getElementById('lyrics-viewport');
    const mainEl = document.querySelector('main[data-visualizer]');
    const mode = mainEl?.getAttribute('data-visualizer') || s.visualizerMode || 'constellation';
    const themeMeta = THEME_PALETTES[mode] || THEME_PALETTES.constellation;
    const art = getSafeArt(s.currentTrack?.albumArt);

    drawThemeBackdrop(mode, s, art, t);
    const { drewCanvasLyrics } = drawStageMediaLayers(stageRoot, mode, s, art, t);
    drawDomWordsOrFallback(stageRoot, mode, s, ms, drewCanvasLyrics);

    // Subtle theme-matched watermark & track footer
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = themeMeta.ink;
    ctx.globalAlpha = 0.72;
    ctx.font = makeFont(20, 800);
    ctx.fillText('G A T E K E E P .', W / 2, 74);

    ctx.globalAlpha = 0.92;
    ctx.font = makeFont(28, 650);
    ctx.fillText(s.currentTrack?.title || '', W / 2, 1112, 570);
    ctx.globalAlpha = 0.68;
    ctx.font = makeFont(22, 450);
    ctx.fillText(s.currentTrack?.artist || '', W / 2, 1152, 560);
    ctx.globalAlpha = 1;
    ctx.fillStyle = themeMeta.accent;
    ctx.fillRect(90, 1208, Math.min(540, (540 * s.currentTimeMs) / Math.max(1, s.durationMs)), 3);
    ctx.restore();
  }

  let previous = -Infinity;
  function loop(now) {
    if (now - previous >= 31) {
      draw();
      previous = now;
    }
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
    const mimeType = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9' + (audio ? ',opus' : ''),
      'video/webm;codecs=vp8' + (audio ? ',opus' : ''),
      'video/webm',
    ].find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) throw new Error('No compatible video encoder.');
    recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 8000000,
      ...(audio ? { audioBitsPerSecond: 192000 } : {}),
    });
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
