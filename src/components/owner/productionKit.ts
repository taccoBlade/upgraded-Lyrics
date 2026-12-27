export type PlatformPreset = 'ig' | 'shorts' | 'youtube' | 'reddit';
export type DurationPreset = 'csv' | '15' | '30' | 'full' | 'manual';

export const EXCEL_HANDOVER_PROMPT = `You are building a content & recording pack for GATEKEEP. (https://gatekeep.saumya.space) — a visual synced-lyric player & DJ companion (web + Android, connects with Spotify or local files). Position it strictly as a visual lyric player & DJ companion, never piracy or unreleased downloads.

Create TWO files in ./recorder/:
1. songs-trending.csv (UTF-8 with BOM, RFC-4180 quoted fields) — directly uploadable into Gatekeep Cinema's CSV Checklist.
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
id, region, title, artist, start_sec, duration_sec (10-15s), theme (ONE exact theme name from the 13 above, locked for the entire video), spray (yes/no), audio_file (blank), ig_audio_start (m:ss.s), ig_hook (3-9 word POV or anticipation line for the first 5s overlay, no em dashes), ig_caption (2 short human lines, conversation starter, no em dashes), ig_hashtags (EXACTLY 5 hashtags starting with #), ig_full_post (caption + blank line + 5 hashtags), pinned_comment (natural 1-liner: Made in Gatekeep, free web + Android, link in bio), with additional tracking columns in Excel only: status (TODO), views, shares, saves, notes.

Validate before finishing: exactly 30 rows (15 global, 15 india), unique ids, ONE valid theme name per row (no pipe-delimited multi-theme cues), exactly 5 hashtags per row, real LRCLIB timestamps, and confirm the .xlsx opens cleanly.

Import the CSV in Profile > Gatekeep Cinema > Queue. Choose the platform and duration in Record. On the phone, start Screen Recorder with device audio. Use portrait for Reels or Shorts and landscape for YouTube or Reddit. For desktop, select This Tab and share tab audio.`;

export const REDDIT_DRAFTS = [
  {
    sub: 'r/SideProject',
    note: 'Share the build and ask a specific question.',
    title: 'I built a lyric player that turns a song into a text conversation',
    body: `I wanted the words to stay readable on a second screen while I mix. I built Gatekeep, a visual lyric player and DJ companion for web and Android. It works with Spotify or local files.

In one theme, a pause between lines looks like someone hesitating before sending a message. In another, the words land on a vinyl sleeve.

https://gatekeep.saumya.space

If you had this on a desk, would you keep one look for the whole set or pick one per song?`,
    firstComment: 'I made the visual layer independent of the player so I could change the typography without restarting a track. Happy to talk through the setup.',
  },
  {
    sub: 'r/design',
    note: 'No promotion or AI posts. Private critique notes only.',
    title: 'How much motion can a lyric line carry before it becomes hard to read?',
    body: `The brief is to make the chorus feel louder on a small screen. The constraints are three inks, a heavy display face and a single highlighted word per line.

I am comparing a static cutout with a moving ink stroke. At reading distance, which one pulls your eye away from the next line?`,
    firstComment: 'The part I would test first is the gap after the highlighted word. A long word can leave very little room for the rest of the line.',
  },
  {
    sub: 'r/webdev',
    note: 'Showoff Saturday only. Use the matching flair and keep it technical.',
    title: '[Showoff Saturday] Keeping a WebGL lyric visualizer in sync through seeks',
    body: `I built a lyric player with a mix of Canvas, WebGL and DOM themes. Each renderer uses the same track position. I ran into a timing problem on repeat takes where the UI could report playback before the seek finished.

I now wait for the correct track ID, a settled seek and a position near the cue point. On phones I use the native viewport because a shader reading the window width can ignore a scaled wrapper.

How would you measure frame drift across different browser capture pipelines?`,
    firstComment: 'The failure case I keep coming back to is recording the same chorus twice. The position left over from the first take can already be past the next cue.',
  },
  {
    sub: 'r/androidapps',
    note: 'Hold. Developer posts are banned here. Use only in a permitted showcase.',
    title: '[DEV] Gatekeep, a visual lyric player and DJ companion for Android and web',
    body: `I built Gatekeep for listening with a phone on a stand. Choose a theme, connect Spotify or open a local file, and follow the lyrics as they play. LEFT ON READ turns the lines into messages. VOID keeps the screen quiet.

https://gatekeep.saumya.space`,
    firstComment: 'On a smaller phone I would start with VOID. If you try a denser theme, I would like to know which text gets hard to read and what screen size you use.',
  },
];

export const CREATOR_DM_TEMPLATE = `Hey, I liked how you timed [specific moment] in your [song] edit. I built Gatekeep, a visual lyric player and DJ companion for web and Android. I tried that section in [theme]. Want me to send the short clip?`;

export const STORY_POLL_IDEAS = [
  'Which look for the next chorus?\nPUNK / FLORA',
  'Pick tonight’s screen\nVinyl sleeve / Text thread',
  'Where would you put the lyrics?\nPhone stand / Second monitor',
  'Next take?\nFirst verse / Last chorus',
];

export const VIDEO_HOOK_PRESETS = [
  'POV: You have an untold story inside you',
  'POV: You started posting on social media',
  'POV: You’re editing a Reel',
  'pov: spotify could never',
  'your phone screen vs mine',
  'spotify lyrics were boring so I built this',
  'paying for spotify just to stare at a plain wall',
  'meanwhile spotify gives you a static font',
  'why does every song get the same font',
  'POV: You found your old headphones',
  'wait till the chorus hits',
  'sound on. give it 5 seconds.',
  'stop scrolling when this line drops',
  'stay for the third line',
  'watch what happens on the drop',
  'hold on. listen to this part.',
  'wait for the exact word hit',
  'POV: The whole crowd sings your line',
  'give it till 0:06. trust me.',
  'headphones on before the hook hits',
  'pov: it is 2am and this hits too hard',
  'do not send this to them',
  'you already know who this reminds you of',
  'some songs hurt better at midnight',
  'that line meant something else last year',
  'imagine reading this at 3am',
  'the song you play when nobody is watching',
  'POV: You’re on the last train home',
  'POV: Your camera roll has a soundtrack',
  'for the one text you never sent',
  'not an after effects edit. real app.',
  'zero editing. recorded live.',
  'built this solo because I got bored',
  'every frame runs live with the song',
  'yes it actually syncs word for word',
  'people keep asking which editor I used',
  'no capcut. no templates. just the app.',
  'made a whole visualizer for one song',
  'this whole thing runs in a browser',
  'one take straight from my phone',
  'pov: your desk setup finally matches the song',
  'pov: your setup just became a concert',
  'rate this setup + song combo',
  'turned my second monitor into this',
  'my old phone has one job now',
  'lights off. second screen on.',
  'the view from my mixing desk',
  'finally found a use for that tablet',
  'one song changed the whole room',
  'what my desk looks like after midnight',
];

export function buildYouTubePack(song: string, artist: string, theme: string) {
  const credit = (song || 'Visualizer Session') + (artist ? ' · ' + artist : '');
  const suffix = ` | ${theme} live lyrics · GATEKEEP.`;
  const title = Array.from(credit).slice(0, 100 - suffix.length).join('') + suffix;
  const description = `${credit} in ${theme}, recorded live in Gatekeep.

Gatekeep is a visual lyric player and DJ companion for web and Android. Connect Spotify or play local files.
https://gatekeep.saumya.space

Which song should I pair with this theme next?

#Gatekeep #LyricVisualizer #MusicVisualizer #SyncedLyrics`;
  return { title, description };
}
