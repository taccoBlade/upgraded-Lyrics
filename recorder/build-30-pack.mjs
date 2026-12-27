#!/usr/bin/env node
/**
 * Generates both recorder/songs-trending.csv (auto-loaded by Recorder Studio)
 * and recorder/gatekeep-30-songs.xlsx (native styled Excel workbook with
 * captions, exactly 5 hashtags per Reel, IG audio timestamps, and tracker columns).
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { buildZipBuffer } from './lib.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SONGS = [
  // ---- GLOBAL (15) ----
  { id: 'global-01-end-of-beginning', region: 'global', title: 'End of Beginning', artist: 'Djo', start: 36.5, dur: 14, themes: '0:LEFT ON READ|1.3:FLORA|3.4:THERMAL|5.3:JS TERMINAL|7.3:PUNK|9.3:EDITORIAL|11.2:VINYL|12.6:CRAFT WORLD', spray: 'no', hook: 'Wait for the chorus.', caption: 'One song. 8 completely different worlds.\nWhich one hits hardest — PUNK, FLORA, or CRAFT WORLD?', hashtags: '#EndOfBeginning #Djo #MusicVisualizer #LyricEdits #Gatekeep' },
  { id: 'global-02-back-to-friends', region: 'global', title: 'back to friends', artist: 'sombr', start: 43.2, dur: 11, themes: '0:LEFT ON READ', spray: 'no', hook: 'pov: this song turns into a 2am text thread', caption: '"How can we go back to being friends..." hits too hard in LEFT ON READ.\nDrop the song you would never actually send.', hashtags: '#BackToFriends #Sombr #2amThoughts #LyricReels #Gatekeep' },
  { id: 'global-03-babydoll', region: 'global', title: 'Babydoll', artist: 'Dominic Fike', start: 14.0, dur: 10, themes: '0:PUNK', spray: 'yes', hook: 'Not After Effects. Live spray paint while it plays.', caption: 'Spotify lyrics were boring so I built a 3-ink punk zine you can tag live.\nKeep it black + bone + hot pink?', hashtags: '#DominicFike #Babydoll #PopPunkAesthetic #IndieBuilder #Gatekeep' },
  { id: 'global-04-swim', region: 'global', title: 'SWIM', artist: 'BTS', start: 11.8, dur: 11, themes: '0:VINYL|3.6:STELLAR|7.2:EDITORIAL', spray: 'no', hook: 'Pick your SWIM world: 1, 2, or 3', caption: '1. VINYL  2. STELLAR  3. EDITORIAL\nWhich theme fits SWIM best? Drop another track + vibe below.', hashtags: '#BTS #BTSSWIM #ARMY #MusicVisualizer #Gatekeep' },
  { id: 'global-05-die-with-a-smile', region: 'global', title: 'Die With A Smile', artist: 'Lady Gaga, Bruno Mars', start: 29.0, dur: 12, themes: '0:FLORA|5.5:VINYL|9.0:DEPTH', spray: 'no', hook: 'If the world was ending, pick the world.', caption: 'Roses blooming right over "Wherever you go, that\'s where I\'ll follow."\nFLORA or VINYL for this one?', hashtags: '#DieWithASmile #LadyGaga #BrunoMars #RomanticEdits #Gatekeep' },
  { id: 'global-06-birds-of-a-feather', region: 'global', title: 'BIRDS OF A FEATHER', artist: 'Billie Eilish', start: 4.5, dur: 11, themes: '0:DEPTH|4.0:FLORA|8.0:STELLAR', spray: 'no', hook: 'Watch the lyrics float off the screen.', caption: 'Billie in DEPTH -> FLORA -> STELLAR.\nTag the person this chorus reminds you of.', hashtags: '#BirdsOfAFeather #BillieEilish #AestheticLyrics #MusicApp #Gatekeep' },
  { id: 'global-07-all-i-want', region: 'global', title: 'All I Want for Christmas Is You', artist: 'Mariah Carey', start: 24.0, dur: 12, themes: '0:CRAFT WORLD|5.5:VINYL|9.0:PUNK', spray: 'yes', hook: 'Cozy cabin pixel mode -> punk chaos.', caption: 'The one time of year CRAFT WORLD matches the chart #1.\nStay cozy or drop into PUNK on the chorus?', hashtags: '#MariahCarey #ChristmasReels #PixelArt #CozyVibes #Gatekeep' },
  { id: 'global-08-sweater-weather', region: 'global', title: 'Sweater Weather', artist: 'The Neighbourhood', start: 21.5, dur: 11, themes: '0:PUNK', spray: 'yes', hook: 'Spotify lyrics vs. tagging your favorite chorus.', caption: 'Wait till the pink paint starts dripping down the wall.\nWhich classic alt track needs the PUNK treatment next?', hashtags: '#SweaterWeather #TheNeighbourhood #AltRock #ZineArt #Gatekeep' },
  { id: 'global-09-somebody-else', region: 'global', title: 'Somebody Else', artist: 'The 1975', start: 57.0, dur: 11, themes: '0:LEFT ON READ', spray: 'no', hook: 'Some choruses should stay in drafts.', caption: 'Built this theme for 2 AM listening sessions.\nSomebody Else in LEFT ON READ hurts a little extra.', hashtags: '#The1975 #SomebodyElse #LateNightVibes #BreakupLyrics #Gatekeep' },
  { id: 'global-10-slow-dancing', region: 'global', title: 'SLOW DANCING IN THE DARK', artist: 'Joji', start: 42.5, dur: 12, themes: '0:LEFT ON READ|2.6:FLORA|5.0:THERMAL|7.4:JS TERMINAL|9.8:DEPTH', spray: 'no', hook: 'Wait for the Joji drop.', caption: 'Calm text thread straight into a heat-vision shader.\nWhich second hit hardest?', hashtags: '#Joji #SlowDancingInTheDark #BeatDrop #VisualLyrics #Gatekeep' },
  { id: 'global-11-less-i-know', region: 'global', title: 'The Less I Know The Better', artist: 'Tame Impala', start: 32.5, dur: 11, themes: '0:PUNK|5.5:EDITORIAL', spray: 'yes', hook: 'Trevor did not deserve this visual.', caption: 'High-contrast cutouts into a clean Swiss poster grid.\nPUNK or EDITORIAL for Tame Impala?', hashtags: '#TameImpala #TheLessIKnowTheBetter #GraphicDesign #PsychedelicRock #Gatekeep' },
  { id: 'global-12-redbone', region: 'global', title: 'Redbone', artist: 'Childish Gambino', start: 38.0, dur: 11, themes: '0:VINYL|3.8:THERMAL|7.4:JS TERMINAL', spray: 'no', hook: '3 vibes for Redbone.', caption: 'Pick your fighter: 1. VINYL  2. THERMAL  3. JS TERMINAL.\nDrop your favorite late-night soul track.', hashtags: '#Redbone #ChildishGambino #VinylAesthetic #LateNightMusic #Gatekeep' },
  { id: 'global-13-timeless', region: 'global', title: 'Timeless', artist: 'The Weeknd, Playboi Carti', start: 34.8, dur: 11, themes: '0:THERMAL|3.8:JS TERMINAL|7.2:PUNK', spray: 'yes', hook: 'Heat-vision shader locked on the beat.', caption: 'THERMAL -> JS TERMINAL -> PUNK on Timeless.\nShould I drop a pure black-and-white theme for Carti?', hashtags: '#TheWeeknd #PlayboiCarti #Timeless #ShaderArt #Gatekeep' },
  { id: 'global-14-apt', region: 'global', title: 'APT.', artist: 'ROSE, Bruno Mars', start: 19.0, dur: 10, themes: '0:PUNK|5.0:EDITORIAL', spray: 'yes', hook: 'Bright chaos > plain scrolling lyrics.', caption: 'Live halftone cover + ransom cutouts on APT.\nDrop the next pop hook you want to see.', hashtags: '#APT #RoseBrunoMars #PopEdits #LyricVideo #Gatekeep' },
  { id: 'global-15-sailor-song', region: 'global', title: 'Sailor Song', artist: 'Gigi Perez', start: 64.0, dur: 11, themes: '0:TYPEWRITER|5.0:FLORA|8.5:VOID', spray: 'no', hook: 'Turning a song into an old love letter.', caption: 'TYPEWRITER ink straight into blooming roses and silence.\nWhat indie song feels like this?', hashtags: '#SailorSong #GigiPerez #IndieFolk #PoetryReels #Gatekeep' },

  // ---- INDIA (15) ----
  { id: 'india-01-aari-aari', region: 'india', title: 'Aari Aari', artist: 'Dhurandhar The Revenge', start: 40.5, dur: 12, themes: '0:THERMAL|3.0:PUNK|6.0:JS TERMINAL|9.0:EDITORIAL', spray: 'yes', hook: 'Spotify lyrics cannot survive this drop.', caption: 'Aari Aari across 4 live worlds.\nWhich Bollywood or Punjabi drop should I record next?', hashtags: '#AariAari #Dhurandhar #DesiReels #BollywoodEdits #Gatekeep' },
  { id: 'india-02-bairan', region: 'india', title: 'Bairan', artist: 'Banjaare', start: 13.0, dur: 11, themes: '0:LEFT ON READ', spray: 'no', hook: 'jab gaana 2 baje ka text ban jaye', caption: 'Bairan in LEFT ON READ hits way too close.\nComment your heartbreak track and I will reply with it.', hashtags: '#Bairan #Banjaare #HindiSadSongs #HeartbreakReels #Gatekeep' },
  { id: 'india-03-finding-her', region: 'india', title: 'Finding Her', artist: 'Kushagra, Bharath', start: 33.0, dur: 12, themes: '0:FLORA|5.5:VINYL|9.0:DEPTH', spray: 'no', hook: 'Jaana, mere sawaalon ka manzar tu.', caption: 'Roses blooming letter-by-letter, then VINYL, then DEPTH.\nFLORA or DEPTH for Finding Her?', hashtags: '#FindingHer #Kushagra #IndieIndia #RomanticReels #Gatekeep' },
  { id: 'india-04-wavy', region: 'india', title: 'Wavy', artist: 'Karan Aujla', start: 9.2, dur: 10, themes: '0:PUNK', spray: 'yes', hook: 'Karan Aujla x hot-pink spray paint zine', caption: 'Literally spraying paint onto Wavy while the lyrics slam live.\nNext artist: Diljit or Seedhe Maut?', hashtags: '#KaranAujla #Wavy #PunjabiMusic #PunjabiReels #Gatekeep' },
  { id: 'india-05-dopamine', region: 'india', title: 'DOPAMINE', artist: 'Guru Randhawa', start: 17.5, dur: 11, themes: '0:THERMAL|3.8:PUNK|7.4:VINYL', spray: 'yes', hook: '3 visuals built for DOPAMINE.', caption: 'From heat-vision glow straight into punk cutouts and vinyl.\nWhich theme matches Guru Randhawa best?', hashtags: '#GuruRandhawa #Dopamine #PunjabiHits #ReelTransitions #Gatekeep' },
  { id: 'india-06-saiyaara', region: 'india', title: 'Saiyaara', artist: 'Faheem Abdullah', start: 46.2, dur: 12, themes: '0:FLORA|6.0:DEPTH', spray: 'no', hook: 'Devanagari lyrics blooming live.', caption: 'Had to make sure Hindi script looked just as clean as English.\nWhich Bollywood ballad hits hardest here?', hashtags: '#Saiyaara #FaheemAbdullah #HindiLyrics #BollywoodReels #Gatekeep' },
  { id: 'india-07-husn', region: 'india', title: 'Husn', artist: 'Anuv Jain', start: 37.8, dur: 12, themes: '0:TYPEWRITER|5.5:FLORA|9.0:VOID', spray: 'no', hook: 'Husn belongs on weathered paper.', caption: 'Anuv Jain in TYPEWRITER -> FLORA -> pure silence.\nTag someone who still plays this on loop.', hashtags: '#Husn #AnuvJain #IndianIndie #DesiAesthetic #Gatekeep' },
  { id: 'india-08-co2', region: 'india', title: 'Co2', artist: 'Prateek Kuhad', start: 12.0, dur: 11, themes: '0:VINYL|5.0:STELLAR', spray: 'no', hook: 'Midnight drive music needs stars.', caption: 'VINYL spotlight into a drifting star map for Co2.\nWhich Prateek Kuhad line is undefeated?', hashtags: '#PrateekKuhad #Co2 #LateNightDrive #IndianMusic #Gatekeep' },
  { id: 'india-09-arz-kiya-hai', region: 'india', title: 'Arz Kiya Hai', artist: 'Anuv Jain', start: 52.0, dur: 12, themes: '0:FLORA|6.0:TYPEWRITER', spray: 'no', hook: 'Shayari mode unlocked.', caption: 'Aise tu lage ki gulaab hai — literally blooming roses over it.\nFLORA or TYPEWRITER?', hashtags: '#ArzKiYaHai #AnuvJain #CokeStudioBharat #HindiShayari #Gatekeep' },
  { id: 'india-10-shararat', region: 'india', title: 'Shararat', artist: 'Shashwat Sachdev', start: 57.0, dur: 11, themes: '0:PUNK|5.5:EDITORIAL', spray: 'yes', hook: 'Punjabi script + punk poster cuts.', caption: 'Real-time Gurmukhi cutouts on Shararat.\nDrop the next movie track you want recorded.', hashtags: '#Shararat #Dhurandhar #BollywoodDance #DesiCreator #Gatekeep' },
  { id: 'india-11-ashke', region: 'india', title: 'Ashke', artist: 'Karan Aujla', start: 47.5, dur: 11, themes: '0:THERMAL|5.5:PUNK', spray: 'yes', hook: 'Gym edit energy, zero CapCut needed.', caption: 'Built this so you can stop spending 2 hours keyframing lyrics.\nKaran Aujla hits different in THERMAL.', hashtags: '#Ashke #KaranAujla #GymReels #PunjabiRap #Gatekeep' },
  { id: 'india-12-pokito', region: 'india', title: 'POKITO', artist: 'Diljit Dosanjh, Daddy Yankee', start: 14.0, dur: 11, themes: '0:EDITORIAL|4.0:PUNK|7.5:JS TERMINAL', spray: 'yes', hook: 'Diljit x Daddy Yankee in 3 worlds.', caption: 'Switch worlds mid-bar without losing a single beat.\n1. EDITORIAL  2. PUNK  3. JS TERMINAL?', hashtags: '#DiljitDosanjh #Pokito #DaddyYankee #GlobalDesi #Gatekeep' },
  { id: 'india-13-jhol', region: 'india', title: 'Jhol', artist: 'Maanu, Annural Khalid', start: 31.0, dur: 12, themes: '0:LEFT ON READ|6.0:DEPTH', spray: 'no', hook: 'Sunn ve mein kithay jaawaan.', caption: 'Jhol starting as a 2 AM chat thread and fading into DEPTH.\nWho should I record next?', hashtags: '#Jhol #Maanu #AnnuralKhalid #DesiIndie #Gatekeep' },
  { id: 'india-14-jo-tum-mere-ho', region: 'india', title: 'Jo Tum Mere Ho', artist: 'Anuv Jain', start: 39.0, dur: 12, themes: '0:FLORA|6.0:STELLAR', spray: 'no', hook: 'For the soft-launch Stories.', caption: 'Pure roses and starlight for "Jo tum mere ho."\nSend this to the one person you thought of.', hashtags: '#JoTumMereHo #AnuvJain #LoveReels #SoftLaunch #Gatekeep' },
  { id: 'india-15-tauba-tauba', region: 'india', title: 'Tauba Tauba', artist: 'Karan Aujla', start: 9.0, dur: 10, themes: '0:PUNK|5.0:THERMAL', spray: 'yes', hook: 'Live spray paint on the hook.', caption: 'Tauba Tauba in 3-ink punk zine straight into thermal heat.\nSave this if you make lyric edits.', hashtags: '#TaubaTauba #KaranAujla #BollywoodReels #TrendingIndia #Gatekeep' },
];

assert.equal(SONGS.length, 30, 'Must have exactly 30 songs');
for (const s of SONGS) {
  const tags = s.hashtags.trim().split(/\s+/);
  assert.equal(tags.length, 5, `${s.id} must have exactly 5 hashtags, got ${tags.length}`);
  assert.ok(tags.every((t) => t.startsWith('#')), `${s.id} hashtags must start with #`);
}

function fmtAudioTime(sec) {
  const m = Math.floor(sec / 60);
  const rem = (sec - m * 60).toFixed(1).padStart(4, '0');
  return `${m}:${rem}`;
}

function csvCell(v) {
  const str = String(v ?? '');
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function xmlEsc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function colLetter(n) {
  let s = '';
  for (let i = n + 1; i > 0; i = Math.floor((i - 1) / 26)) {
    s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  }
  return s;
}

// 1. Write recorder/songs-trending.csv (all 30 songs, directly consumed by Recorder Studio)
const csvHeaders = [
  'id', 'region', 'title', 'artist', 'start_sec', 'duration_sec', 'themes', 'spray', 'audio_file',
  'ig_audio_start', 'ig_hook', 'ig_caption', 'ig_hashtags', 'ig_full_post', 'pinned_comment',
];
const rows = SONGS.map((s) => {
  const igAudioStart = fmtAudioTime(s.start);
  const fullPost = `${s.caption}\n\n${s.hashtags}`;
  const pinned = `Made in Gatekeep (free web + Android, link in bio) — works with Spotify or local files.`;
  return [
    s.id, s.region, s.title, s.artist, s.start, s.dur, s.themes, s.spray, '',
    igAudioStart, s.hook, s.caption, s.hashtags, fullPost, pinned,
  ];
});
const csvOut = [csvHeaders, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
fs.writeFileSync(path.join(__dirname, 'songs-trending.csv'), csvOut, 'utf8');

// 2. Build native OOXML .xlsx workbook with bold header, wrap text, freeze pane & autofilter
const xlsxHeaders = [...csvHeaders, 'status', 'views', 'shares', 'saves', 'notes'];
const xlsxRows = rows.map((r) => [...r, 'TODO', '', '', '', '']);
const colWidths = [26, 9, 26, 22, 10, 11, 34, 7, 12, 13, 30, 44, 40, 48, 38, 12, 10, 10, 10, 24];
const lastCol = colLetter(xlsxHeaders.length - 1);
const lastRow = xlsxRows.length + 1;

function sheetXml() {
  const cols = colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const renderRow = (cells, rIdx, styleIdx, height) => {
    const hAttr = height ? ` ht="${height}" customHeight="1"` : '';
    const cs = cells.map((val, cIdx) => {
      const ref = `${colLetter(cIdx)}${rIdx}`;
      if (typeof val === 'number' && Number.isFinite(val)) {
        return `<c r="${ref}" s="${styleIdx}"><v>${val}</v></c>`;
      }
      return `<c r="${ref}" t="inlineStr" s="${styleIdx}"><is><t xml:space="preserve">${xmlEsc(val)}</t></is></c>`;
    }).join('');
    return `<row r="${rIdx}"${hAttr}>${cs}</row>`;
  };
  const body = [
    renderRow(xlsxHeaders, 1, 1, 26),
    ...xlsxRows.map((r, i) => renderRow(r, i + 2, i % 2 === 0 ? 2 : 3, 56)),
  ].join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <cols>${cols}</cols>
  <sheetData>${body}</sheetData>
  <autoFilter ref="A1:${lastCol}${lastRow}"/>
</worksheet>`;
}

const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="30 Songs" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="10"/><color rgb="FF111116"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF141418"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF6F5F2"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left style="thin"><color rgb="FFE0DDD5"/></left><right style="thin"><color rgb="FFE0DDD5"/></right><top style="thin"><color rgb="FFE0DDD5"/></top><bottom style="thin"><color rgb="FFE0DDD5"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`;

const xlsxBuf = buildZipBuffer([
  { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
  { name: '_rels/.rels', data: Buffer.from(rootRels, 'utf8') },
  { name: 'xl/workbook.xml', data: Buffer.from(workbook, 'utf8') },
  { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(wbRels, 'utf8') },
  { name: 'xl/styles.xml', data: Buffer.from(styles, 'utf8') },
  { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheetXml(), 'utf8') },
]);

fs.writeFileSync(path.join(__dirname, 'gatekeep-30-songs.xlsx'), xlsxBuf);
console.log(`Wrote songs-trending.csv (30 songs) & gatekeep-30-songs.xlsx (${xlsxBuf.length} bytes)`);
