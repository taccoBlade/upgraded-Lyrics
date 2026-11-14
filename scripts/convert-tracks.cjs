const fs = require('fs');
const path = require('path');

const personalSiteFile = 'C:/Users/saumy/Downloads/personalsite/personalsite/lib/spotifyTracks.ts';
if (!fs.existsSync(personalSiteFile)) {
  console.error('File does not exist:', personalSiteFile);
  process.exit(1);
}

const content = fs.readFileSync(personalSiteFile, 'utf8');
const jsonStr = content.replace(/^export const spotifyTracks = /, '').replace(/;\s*$/, '');
const tracks = JSON.parse(jsonStr);

function rgbaToHex(rgba, fallback = '#7C3AED') {
  if (!rgba) return fallback;
  const match = rgba.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return fallback;
  const r = parseInt(match[1], 10).toString(16).padStart(2, '0');
  const g = parseInt(match[2], 10).toString(16).padStart(2, '0');
  const b = parseInt(match[3], 10).toString(16).padStart(2, '0');
  return '#' + r + g + b;
}

const converted = tracks.map((t, idx) => {
  const glow = rgbaToHex(t.glow, '#7C3AED');
  const rain = rgbaToHex(t.rainColor, '#06B6D4');
  const cleanTitle = t.title.replace(/\\"/g, '"');
  const cleanArtist = t.artist.replace(/\\"/g, '"');

  return {
    id: `ps-${idx + 1}`,
    title: cleanTitle,
    artist: cleanArtist,
    album: cleanTitle,
    themeSlug: 'personal-site',
    durationMs: 30000,
    audioSrc: t.src,
    albumArt: t.coverUrl,
    palette: ['#05050A', '#0F172A', glow, rain],
    vibeTag: 'Personal Site Rotation',
    storyQuote: `${cleanTitle} — ${cleanArtist}`,
    lyrics: [
      { timeMs: 0, text: `(${cleanTitle})` },
      { timeMs: 3500, text: cleanTitle },
      { timeMs: 8200, text: cleanArtist },
      { timeMs: 14000, text: `♪ ${cleanTitle} by ${cleanArtist} ♪` },
      { timeMs: 20000, text: 'frequency syncing across the visualizer' },
      { timeMs: 25500, text: '(fading out into the soundscape)' },
    ],
  };
});

const outTs = `import { DemoTrack } from './demoTracks';

export const PERSONAL_SITE_TRACKS: DemoTrack[] = ${JSON.stringify(converted, null, 2)};
`;

const dest = path.resolve(__dirname, '../src/data/personalSiteTracks.ts');
fs.writeFileSync(dest, outTs, 'utf8');
console.log('Successfully wrote', converted.length, 'tracks to', dest);
