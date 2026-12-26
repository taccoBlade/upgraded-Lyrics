# Gatekeep • Start with the line you remember

Proposed product plan from 0.3.9 · [DJ Flow performance plan](flow/DJ_FLOW_ROADMAP.md)

**Let people save, find, sing and send the exact part of a song they love.** Gatekeep already knows which word is playing. Use that advantage across the library, the visualizer and the DJ.

Android Auto and two new themes are already in progress. Keep them on their current tracks. The new themes can take part in the musical cues below as they become ready. The car experience should work without any of the visual interactions here.

## What the first release should feel like

You hear a line in the second chorus that hits differently. Hold it, tap **Save line**, and keep listening. Tomorrow, type three words you remember. Gatekeep finds the right recording, opens the theme you saved and plays from two seconds before that exact chorus. The first chorus stays where it belongs.

### 1. Saved Lines and a way to find them

**Smallest useful version**

1. Add **Save line** to the lyric interaction and the player menu. Show a small timeline mark and an Undo action. The menu also works for canvas themes, keyboard users and screen readers.
2. Add **Lines** beside Favourites and History in the existing Library. Each item has a song, artist, timestamp, optional note and a small theme preview. Save locally first.
3. Keep the recording ID, source version, lyric revision, time range, occurrence number and theme. Store a text fingerprint to detect changes. Use available lyrics and the user’s own notes for search. Private notes stay private.
4. Offer **Replay**, **Loop phrase** and **Play full song**. Reuse the existing loop behavior. Make preview explicit and preserve the original queue, position, theme and paused state on return. If the recording changes, ask the listener to confirm a new match.

**Pass when** saving leaves playback untouched, the second chorus survives a restart, deleting a line removes its marker, and an unavailable version never silently opens a cover or live take.

### 2. Let a chorus evolve every time it returns

Build on the existing [Moments analysis](../src/engine/moments/MomentAnalyzer.ts) and [theme transitions](../src/components/visualizer/ThemeTransitionOrchestrator.tsx). Identify repeated sections once per track. Give themes the section, its occurrence number, the active word and the scheduled musical cues from DJ Flow.

| Moment | Flora | A minimal typography theme |
| --- | --- | --- |
| First chorus | Buds appear on a few stressed words. | A single word takes the accent color. |
| Second chorus | Those buds open when the same words return. | The line breaks shift to emphasize the answering phrase. |
| Final chorus | A butterfly follows the repeated phrase and lands on its final word. | The line expands into the full width, then settles back. |
| Instrumental or uncertain timing | The word decorations clear. The original control vines stay anchored. | Let the artwork breathe until the next verified line. |

Pilot this in Flora and one existing lightweight theme. Give both incoming themes an optional way to respond. Keep word decorations away from the controls. Derive each scene from the song position so seeking directly to the finale works. Offer a still, high-contrast version for reduced motion.

### 3. Send a line and get one back

The sender chooses a saved moment, adds a dedication and sends a link. The recipient sees the song, time and dedication before pressing Play. They can answer with a line from another track. **Play the exchange** turns the two moments into a call and response, with DJ Flow choosing a short handoff that protects both lines.

- Share track references, timestamps, a theme choice and the explicitly written dedication. Keep audio, lyric files, private notes and playback credentials out of links.
- Start with a one-way link and a separate reply link. Support expiry and revocation for hosted exchanges. A forwarded link can be opened by anyone holding it, so make that clear before sending.
- Resolve each recording through the recipient’s available sources. If it is unavailable, keep the dedication readable. Pause the current session only after the listener chooses to preview. On exit, restore their queue and playback state.

**Pass when** two people can exchange a pair of lines without a public profile, a public feed or any changes to their saved queues.

## What comes after the first three

| Priority | Feature | First version worth building |
| --- | --- | --- |
| Next | **Find a song by a half-remembered line** | Extend saved-line search to available lyrics from recent listens. Match alternate spellings across Hindi, Punjabi and Roman script. Show the singer and timestamp, and state which library was searched. |
| Next | **Sing in two scripts** | Let listeners choose original, Romanized or stacked lyrics. Show the next phrase early, replay it, then hide a few words on the second pass. Review transliteration with fluent speakers. Use line-level highlighting where word timing is uncertain. |
| Next | **Fix this line** | Tap the moment a line actually starts. Preview a local timing correction for that recording, compare it to the original and undo it. Two anchor points can correct gradual drift. Keep the audio clock unchanged. |
| Later | **Living-room screen** | Pair a larger display with a temporary code. The host device plays the audio. A muted display shows synced lyrics. Guests can suggest tracks and vote, and the host approves additions. Joining or disconnecting cannot interrupt playback. |
| Later | **Your month in lines** | Create a private collection of replayed moments. Offer a one-tap playlist of their full songs and an optional DJ set. Show the collection only when there is enough listening history. |

## How to sequence the work

| Milestone | DJ work | Lyrics and product work | Demo that earns the next step |
| --- | --- | --- | --- |
| A | Shared transition choices and reliable vocal boundaries | Save and replay one line | Both players preserve the same opening hook. A saved second chorus reopens correctly. |
| B | One beat-timed drum roll and an accurate visual cue | Evolving choruses in two themes | The eight-second handoff works after a seek, under load and with reduced motion. |
| C | Last-word echo, reverse swell and intensity across a set | Send a line and reply | A two-song exchange sounds intentional and leaves the listener’s original session intact. |
| D | Save favorite transitions and test a longer set | Test dual-script singing and lyric search with listeners | Use repeat listens, successful searches and feedback to choose the next investment. |

Keep the main player quiet. Put line actions on the active lyric, collections in Library and advanced controls in the existing DJ console. Preserve existing account permissions for Moments, Remix and owner tools. Consider each new public action separately.

## Release checks

- Compare saved-line replays, successful returns to the original session, and which transitions listeners prefer. Use opt-in counts without lyric text or personal messages.
- Test a low-powered phone, a desktop browser, reduced motion and a long queue. Compare frame times and memory against the current build. When a device struggles, simplify visual detail first. Do not delay audio to finish an animation.
- Follow [AGENTS.md](../AGENTS.md). Run `npm ci`, `npm test` and `npm run test:playback`. For native changes run `gradle :app:assembleRelease :app:lintRelease` from `android-gatekeep`. A failed playback check blocks shipping.
- On a physical phone, listen through a locked two-song queue for at least a minute. Check the timeline, artwork, pause for ten seconds, resume, seek, skip both ways, an incoming call, queue end and unlock. Confirm one audible stream and the correct position. Until the owner verifies a new baseline, keep `stable-0.3.8` fixed and label candidate builds as awaiting device verification.
