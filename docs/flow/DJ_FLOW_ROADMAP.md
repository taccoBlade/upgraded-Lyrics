# DJ Flow • Let one song finish the other’s sentence

Proposed roadmap from Gatekeep 0.3.9 · [Wider app plan](../PRODUCT_ROADMAP.md)

**The first thing to build is an eight-second transition worth replaying.** Pick two tracks where the last sung phrase of one sets up the opening line of the other. The DJ makes room for the answer. The lyric visualizer shows the connection. Keep DJ Flow always on, with its boldest moves reserved for the right pairs.

## The eight-second demo

Use two cleared, beat-aligned 120 BPM recordings in 4/4. Choose an outgoing track with a clean drum hit after the last line and an incoming track whose opening vocal and kick land together. Preload both. The incoming recording starts from its opening hook at six seconds.

| Time | What you hear | What you see in Flora |
| --- | --- | --- |
| 0–2 s | The outgoing singer starts the final phrase at full level. | The line stays readable. A butterfly settles on its last word. |
| 2–4 s | The singer finishes. The low end starts to lift away. | Only the final word holds its color. |
| 4–6 s | Repeat a real drum hit for one beat, two half beats and four quarter beats. Leave the fourth beat clear for the pickup. | The petals pulse with the repeats. The butterfly lifts into the space between lines. |
| 6–8 s | The new kick, bass and opening lyric arrive together. The old track leaves with a short, filtered tail. | The butterfly lands on the new word as it blooms. The UI flowers and stems stay attached to their controls. |

Try the same pair with just the vocal handoff. If the drum fill makes a great line harder to hear, the simpler take wins.

## Build in this order

### 1. Teach the DJ where to leave space

- Give both players the same transition selection logic. [AudioController](../../src/components/player/AudioController.tsx) can already consult the [advanced planner](../../src/engine/flow/planning/TransitionPlanner.ts). [YouTubeMusicPlayer](../../src/components/player/YouTubeMusicPlayer.tsx) uses the quicker pair selector. Keep the quick path available whenever analysis misses its deadline.
- Analyze the **actual ending** of the outgoing recording and the **actual opening** of the next one. Preserve confident beat positions, vocal boundaries, section changes, and the time range each analysis covers. Never infer a silent outro from an intro-only scan.
- Score two or three possible handoffs. Protect the final syllable and the opening hook first, then consider beat alignment, key, level and energy. Let an early vocal pickup lead the kick when that is how the song was written.
- Put one explanation in the existing private DJ console, such as “Kept the opening line intact” or “Chose an echo because the tempos drift.” Draw the preview curves from the same automation the listener will hear.

**First milestone** — Audition ten song pairs. Include a Punjabi rap pickup, a Hindi ballad with a long last note, a live recording, a tempo jump and an instrumental. Both players should choose the same handoff given the same audio access and evidence.

### 2. Add three moves with distinct musical jobs

| Move | When to use it | What to build |
| --- | --- | --- |
| **Drum roll** | A clean rhythmic gap before a high-energy entrance | Capture one clean hit in memory. Retrigger progressively shorter slices with tiny fades at the edges. Keep the main deck moving. |
| **Last-word echo** | A rapper leaves a gap or the two tempos clash | Send only the end of the phrase into a filtered delay. Duck the repeats under the next voice. Skip it when the next singer comes straight in. |
| **Reverse swell** | A spacious instrumental leads into a chorus | Reverse a short, vocal-free piece of the incoming recording in memory. Fade it up to the downbeat, then let the original attack through untouched. |

Start with the existing Web Audio graph. Schedule the next few beats on the audio clock so a dropped animation frame cannot move a drum hit. Add an AudioWorklet only if measured timing or buffering requires it. Keep snippets in a bounded memory buffer and discard them on handoff or cancellation.

Use one featured move per handoff. Avoid repeating it on consecutive transitions. On embedded or externally controlled playback, use only the controls the source supports. If the next deck stalls, keep the current song audible and let the existing queue policy take over.

### 3. Make the visuals follow the actual performance

Publish the scheduled impact time, actual deck levels and active vocal source to the [visual director](../../src/engine/flow/visual/FlowVisualDirector.ts). A bass cut can happen well before the midpoint. A quiet breath can deserve an empty screen. Drive these moments from playback time and rebuild the correct scene immediately after a seek.

Give each new theme the same four cues — final word, pickup, impact and first word. Start with one small visual response per cue. Reduced motion gets a color or opacity change. Keep all visual work independent of audio scheduling.

### 4. Give a whole queue a shape

Start with a six-song set. Try a warm opening, two rising transitions, a quiet breath, one peak and a gentle landing. Adjust the **mix intensity** in the chosen order. Offer **Build a set** as a separate preview for eligible playlist tracks, with protected entries locked and an explicit Apply action.

Add **Keep this mix**, **Protect this intro** and **Too much** to the existing console. Save cue times, strategy, recording IDs and source versions. Recheck them when a recording changes. Audition alternatives in a separate preview that leaves the live queue and position intact. Keep current console permissions.

**Later experiment** — With artist-supplied stems, let the last vocal ride the next instrumental for one bar. Require an explicit match between stems and recording. Defer live phone-based stem separation until it passes the same battery, latency and interruption checks as normal playback.

## Decide by listening

Compare 0.3.9 and the candidate blind at matched loudness over the same ten pairs. Score the first word, last word, timing, vocal clarity and desire to replay. A proposed first target is seven preferred transitions out of ten, zero missing hooks and zero audible clicks. Listen on headphones and a phone speaker. Keep the results by pair so a great dance mix cannot hide a bad ballad.

Record the output during a test fill. Confirm immediate silence on pause or call, no delayed repeats after a seek, and one audible stream after handoff. Compare screen-on and locked playback. The [project playback checks](../../AGENTS.md) apply to every release. Only the owner can change the phone-verified 0.3.8 baseline.
