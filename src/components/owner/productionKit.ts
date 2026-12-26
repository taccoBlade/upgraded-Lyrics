export type PlatformPreset = 'ig' | 'youtube' | 'reddit';
export type DurationPreset = 'csv' | '15' | '30' | 'full' | 'manual';

export const EXCEL_HANDOVER_PROMPT = `You are building a content & recording pack for GATEKEEP. (https://gatekeep.saumya.space) — a visual synced-lyric player & DJ companion (web + Android, connects with Spotify or local files). Position it strictly as a visual lyric player & DJ companion, never piracy or unreleased downloads.

Create TWO files in ./recorder/:
1. songs-trending.csv (UTF-8, RFC-4180 quoted fields) — directly uploadable into Gatekeep Cinema's CSV Checklist.
2. gatekeep-30-songs.xlsx — styled Excel workbook (bold dark header #141418 with white text, frozen row 1, auto-filter, zebra fill #F6F5F2, wrapped text, generous column widths, row height ~56).

Songs (30 total: 15 Global + 15 India):
- Pick 15 trending Global Instagram Reels songs + 15 trending India (Bollywood, Punjabi, Hindi Indie, Desi) Reels songs for the current month/year.
- Verify real synced lyric timestamps against https://lrclib.net/api/search?q=<title>+<artist> before picking start_sec (0.3-1.0s before the chorus/hook hits). Never guess timestamps.

Exact Live Theme Names (use ONLY these 13):
STELLAR, JS TERMINAL, THERMAL, EDITORIAL, VOID, VINYL, TYPEWRITER, CRAFT WORLD, FLORA, DEPTH, LEFT ON READ, PUNK, ATLAS

Single-Theme Rule (ONE theme per song — NEVER switch themes mid-clip):
Pick the ONE theme that best fits each song's mood and genre:
- Breakup / 2am / texting / sad indie -> LEFT ON READ
- Pop-punk / alt-rock / skate / chaotic / rebellious -> PUNK
- Poetic / romantic / Hindi love / acoustic ballad -> FLORA
- Phonk / gym / hard beat drop / aggressive hip-hop -> THERMAL
- Coder / synth / cyber / dark electronic -> JS TERMINAL
- Indie / city-pop / cinematic / design-nerd / versatile -> ATLAS
- Dreamy / night drive / cosmic / atmospheric -> STELLAR or DEPTH
- Minimal / raw / emotional vocal spotlight -> VOID
- Classic album / retro / warm soulful -> VINYL or TYPEWRITER
- Bold editorial / hip-hop anthem / sharp typography -> EDITORIAL
- Nostalgic / lo-fi / cozy / playful -> CRAFT WORLD

Exact Columns (in order):
id, region, title, artist, start_sec, duration_sec (10-15s), theme (ONE exact theme name from the 13 above, locked for the entire video), spray (yes/no), audio_file (blank), ig_audio_start (m:ss.s), ig_hook (3-9 words anticipation hook for the first 5s blurred glass pill, no em dashes), ig_caption (2 short human lines, conversation starter, no em dashes), ig_hashtags (EXACTLY 5 hashtags starting with #), ig_full_post (caption + blank line + 5 hashtags), pinned_comment (natural 1-liner: Made in Gatekeep, free web + Android, link in bio), plus Excel tracking columns: status (TODO), views, shares, saves, notes.

Validate before finishing: exactly 30 rows (15 global, 15 india), unique ids, ONE valid theme name per row (no pipe-delimited multi-theme cues), exactly 5 hashtags per row, real LRCLIB timestamps, and confirm the .xlsx opens cleanly.

Recording handover: Open Gatekeep (owner login) -> Profile/Settings -> Gatekeep Cinema -> Queue -> Load Song CSV -> pick a song row -> Record selected. For IG Reels (9:16), open on your phone, start your phone's built-in Screen Recorder, and tap Start IG Stage (native full-screen 9:16, zero crop, zero REC watermark). For YouTube/Reddit (16:9), open on PC Chrome/Edge and click Record PC (16:9 HD + Audio) with "This Tab" + "Also share tab audio" checked. Cinema auto-loads the song, locks its single theme, starts 3s before start_sec, shows the 5s frosted-glass ig_hook at start, finishes cleanly, and pauses playback automatically.`;

export type RedditDraft = {
  id: string;
  sub: string;
  timing: string;
  title: string;
  body: string;
  firstComment: string;
};

export const REDDIT_DRAFTS: RedditDraft[] = [
  {
    id: 'sideproject',
    sub: 'r/SideProject',
    timing: 'Day 4 · Reply fast for 3 hrs',
    title:
      'I got tired of boring synced lyrics so I built a visualizer that turns songs into live pop-punk zines, 2 AM text threads, and thermal shaders',
    body: `Most music apps give you the exact same blurred gradient + white text line. I wanted synced lyrics to feel like the actual mood of the song instead of a template.

So I built Gatekeep (free, web + Android) — a visual lyric player and DJ companion that plugs into Spotify or local files and switches the whole visual world live without interrupting playback.

13 live themes right now:
- PUNK: strict 3-ink pop-punk zine (black, bone, hot pink) where you can drag to spray paint ink and drips live
- ATLAS: 6 morphing editorial worlds (RISO, NOIR, BLUE, ACID, DUSK, KINO)
- LEFT ON READ: turns songs and pauses into a 2 AM text thread
- FLORA: crimson roses blooming around Playfair serif lyrics
- THERMAL: real-time WebGL heat-vision shader
- JS TERMINAL, STELLAR, EDITORIAL, VINYL, TYPEWRITER, CRAFT WORLD, VOID, DEPTH

Live link: https://gatekeep.saumya.space

Looking for brutal feedback:
1. Which theme grabs you first (and which feels weakest)?
2. Is a 13-theme picker overwhelming, or should new users start with 4-5 picks?`,
    firstComment: `Stack + honest trade-offs:
- Built with Next.js 15, React 19, TypeScript, Tailwind, Framer Motion, Zustand, Canvas2D, WebGL2 shaders, plus an Android wrapper.
- Web works with no account needed; Spotify control requires your own Spotify setup/Premium (API limit, not mine).
- Keeping lock-screen playback alive across theme switches is my #1 rule. Happy to answer anything about Canvas2D halftones/drips, word-level sync, or WebGL mobile quirks.`,
  },
  {
    id: 'design',
    sub: 'r/design / r/graphic_design',
    timing: 'Day 7 · Check critique/showcase rules',
    title:
      'Honest critique wanted: I restricted this music visualizer to 3 inks (black, aged bone, hot pink) instead of rainbow gradients — what would you cut or tighten?',
    body: `I am a solo dev trying to get better at restraint in visual design. Most lyric visualizers throw glowing purple/cyan gradients at everything.

For PUNK, I forced a strict 3-ink palette:
- Toner black #0A0A0C
- Aged bone #EDE8DD
- Fluorescent hot pink #FF1683

Each line picks one keyword for ransom-cutout poster treatment while skipping filler words, and you can drag across the canvas to leave ink blots, drips, and dry-brush slashes.

Be harsh:
- Where is the hierarchy fighting itself?
- Does the live spray layer help or hurt readability?
- Any spacing/type details that immediately scream "dev-designed"?`,
    firstComment:
      'Leaving the live link out on purpose because I genuinely want art direction first. Happy to drop it if anyone wants to try it directly.',
  },
  {
    id: 'webdev',
    sub: 'r/webdev',
    timing: 'Day 10 · Showoff Saturday only',
    title:
      'Showoff Saturday: 13 real-time lyric visualizers (Canvas2D ink drips, WebGL heat-vision shader, 3D sleeve) running behind one persistent audio player',
    body: `The hardest part of building Gatekeep (https://gatekeep.saumya.space) wasn't the visual themes — it was making sure switching between WebGL2 shaders, heavy Canvas2D loops, and CSS 3D layouts never glitches audio or drops word-level sync.

Key details:
- Word-level sync clock decoupled from React re-renders so highlights hit within ~1-2 frames.
- Strict 3-ink Canvas2D engine (PUNK): capped ring buffers for blots, drips, spray nodes, and dry-brush slashes so dragging stays smooth on mobile.
- Deterministic hero-word scorer with zero LLM calls, graceful fallback on Indic/CJK/Arabic/Cyrillic scripts.
- Isolated playback controller so theme switches and previews never interrupt audio.

Limitations: heavy shaders tax low-end Android (lite mode toggle included); Spotify SDK needs Premium.`,
    firstComment:
      'Would love perf feedback on Safari iOS or mid-range Android, plus anything you would simplify.',
  },
  {
    id: 'androidapps',
    sub: 'r/androidapps',
    timing: 'Day 13 · Use [DEV] flair',
    title:
      '[DEV] Gatekeep — Free visual lyric player & DJ companion (13 live themes, Spotify or local files, web + Android)',
    body: `I built Gatekeep because I wanted full-screen synced lyrics that feel alive on a desk or dock instead of plain scrolling text.

What works right now:
- 13 live themes (PUNK graffiti zine, ATLAS 6-world press, LEFT ON READ 2 AM texts, FLORA, THERMAL, JS TERMINAL, VINYL, EDITORIAL, TYPEWRITER, CRAFT WORLD, STELLAR, VOID, DEPTH)
- Spotify sync or local audio files
- Lock-screen media controls, queue, repeat modes, DJ Mix transitions
- Free, no ads, web + Android APK

Honest limitations:
- Spotify control requires Spotify Premium (API rule)
- Shader themes (THERMAL) use more battery than VOID / LEFT ON READ (Lite Graphics toggle helps)
- Still testing OEM battery killers on different Android phones

Link: https://gatekeep.saumya.space`,
    firstComment:
      'Tell me what breaks on your phone or which theme looks weakest — shipping fixes based directly on feedback.',
  },
];

export const CREATOR_DM_TEMPLATE = `yo loved your [Song] edit — made a quick 10s version in a live visualizer I built (real app, not After Effects) so you can literally swap vibes or spray paint on the lyrics while it plays.

attached it if you ever wanna use it — free to mess with at gatekeep.saumya.space, no shoutout required unless you want to!`;

export const STORY_POLL_IDEAS = [
  'Keep PUNK 3-ink raw or add custom ink colors?',
  'LEFT ON READ or FLORA for late-night songs?',
  'Drop a song + vibe — I will reply with a Reel in Gatekeep',
  'ATLAS world vote: RISO light mode or NOIR dark mode?',
];

export const VIDEO_HOOK_PRESETS = [
  'pov: spotify could never',
  'your phone screen vs mine',
  'spotify lyrics were boring so I built this',
  'paying for spotify just to stare at a plain wall',
  'meanwhile spotify gives you a static font',
  'spotify could ship this tomorrow and still wont',
  'delete the plain lyric screen already',
  'why do all music apps look the same',
  'pov: you upgraded your lyrics',
  'this is what lyrics should actually feel like',
  'wait till the chorus hits',
  'sound on. give it 5 seconds.',
  'stop scrolling when this line drops',
  'stay for the third line',
  'watch what happens on the drop',
  'hold on. listen to this part.',
  'wait for the exact word hit',
  'do not blink for 5 seconds',
  'give it till 0:06. trust me.',
  'headphones on before the hook hits',
  'pov: it is 2am and this hits too hard',
  'do not send this to them',
  'you already know who this reminds you of',
  'some songs hurt better at midnight',
  'this line lives rent free in my head',
  'imagine reading this at 3am',
  'the song you play when nobody is watching',
  'why does this lyric know my life',
  'too real for a regular lyric screen',
  'for the one text you never sent',
  'not an after effects edit. real app.',
  'zero editing. recorded live.',
  'built this solo because I got bored',
  'every frame runs live with the song',
  'yes it actually syncs word for word',
  'people keep asking which editor I used',
  'no capcut. no templates. just the app.',
  'made a whole visualizer for one song',
  'watch a web app cook harder than editors',
  'real-time lyrics hit different',
  'rate this theme out of 10',
  'drop a song and I will record it next',
  'which theme fits this song better',
  'send this to someone with good music taste',
  'tell me this is not the cleanest lyric view',
  'you are about to discover a new obsession',
  'if you know this song we can be friends',
  'name the first person you thought of',
  'this song deserves its own world',
  'gatekeep this app or share it',
];

export function buildYouTubePack(songTitle: string, artist: string, themeName: string) {
  const cleanTitle = songTitle || 'Visualizer Session';
  const who = artist ? ` — ${artist}` : '';
  const title = `${cleanTitle}${who} | ${themeName} Live Lyric Visualizer (GATEKEEP.)`;
  const description = `${cleanTitle}${who} visualized live in ${themeName} mode on GATEKEEP.

Try it free (web + Android, connects with Spotify or local files):
https://gatekeep.saumya.space

Drop a song + theme in the comments for the next video.

#Gatekeep #LyricVisualizer #MusicVisualizer #${themeName.replace(/[^A-Za-z0-9]/g, '') || 'Lyrics'} #SyncedLyrics`;
  return `${title}\n\n${description}`;
}
