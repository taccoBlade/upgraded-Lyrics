# Gatekeep Cinema

Open **Profile → Gatekeep Cinema** with the confirmed primary owner account. A server check unlocks the studio. A second authenticated request loads the controller. Closing Cinema drops in-memory takes. Save any clips you want to keep first. The CSV, selection and hook styling stay in this browser.

## Phone

1. In **Record**, select **Phone**. Choose **Reels** or **Shorts** for portrait, **YouTube** or **Reddit** for landscape.
2. Choose a duration and opening text. **POV Gold**, **POV Ink** and **POV White** place serif text directly on the picture. **Glass** adds the frosted badge. Pick a preset, shuffle, or type a line to override the CSV. **Use CSV hook** restores the row’s copy.
3. Start the phone’s built-in screen recorder with device audio. Tap **Start Stage** for the chosen platform. If automatic rotation is unavailable, turn the phone when prompted. The countdown ends at the cut point. Tap the invisible bottom-right corner to stop early.
4. Stop the system recorder. Trim away loading, countdown and ending controls in Photos. Cinema has the caption ready to copy.

The phone controls file creation, audio permissions, resolution and aspect ratio. A tall phone retains its native viewport. Use a device or recorder set to the target ratio for an exact 9:16 or 16:9 file. A phone queue run creates one continuous system recording, with loading and cue periods between takes.

## Desktop Chrome

Choose **PC tab** and **YouTube** or **Reddit**. Use a 16:9 viewport, select **This Tab** and enable tab audio. The studio requests 1920×1080 at 60 fps. Actual frame cadence depends on the page, browser and hardware. Keep the tab visible. The small REC control stops the take. Review the unmuted preview and save or share the file. An audio track badge confirms the presence of a stream. Listen to check the sound.

## Queue

Import a UTF-8 CSV. The [single-theme pack](../recorder/gatekeep-30-songs-single-theme.csv) shows the columns. Quoted commas, embedded newlines, a leading BOM and legacy pipe-delimited theme cues are supported. Only the first theme is used. Keep row IDs stable when replacing a checklist.

With **Auto-cue CSV** enabled, tapping a song starts a take. Use **Prev** and **Next** to browse. Switch Auto-cue off to select without starting or to record from the current player position in Record. **Full song** always cues to zero.

**Run remaining** uses unchecked rows in file order with the selected duration. Choose **CSV** to use each row’s timing and **Match font per song** to select type automatically. The batch pauses on failure. Retry, skip, or pause after the current take from the cue controls. On desktop hover at bottom right for these controls during recording. A stopped or skipped row stays unchecked. Fully completed rows are checked automatically. Resume by running the remaining rows again. Chrome may ask for multiple-download permission. Use Prev and Next in the review to recover individual clips while Cinema is open.

Promote only prepares copy. Review [r/SideProject](https://www.reddit.com/r/SideProject/), [r/design](https://www.reddit.com/r/design/), [r/webdev](https://www.reddit.com/r/webdev/) and [r/androidapps](https://www.reddit.com/r/androidapps/) before using any draft. The design and Android drafts are flagged for private use because those communities restrict promotion. No social account connection is needed.

## Local batch and editing

From the repository root with Gatekeep account settings in `.env.local`, run `npm ci` and `npm run recorder`. Open [the local recorder](http://127.0.0.1:4100/recorder) and sign in with the primary Gatekeep email and password. The form authenticates with the configured Supabase instance. The local session is in memory. Sign out when done.

Use installed Chrome with hardware WebGL2, Playwright’s video support and FFmpeg with ffprobe. Set `FFMPEG_PATH` if FFmpeg is outside PATH. The renderer rejects software graphics. Leave the Chrome window visible when using headed capture.

- For sound, put local audio in `recorder/audio/` and use only the filename in `audio_file`. Blank fields yield silent videos. The recorder never downloads audio. A local `<id>.lrc` in the same folder supplies timed lyrics. Otherwise the companion queries LRCLIB. It looks up cover metadata on iTunes.
- Choose one or both formats. **Full song in landscape** uses the track duration. The desktop renderer runs at real time and records a master per format. The frame rate menu sets the encoded output rate. It cannot create extra real frames.
- Trims remove seconds from each end before the fades. **Re-cut last batch** uses the original masters and creates a new export directory. Each ZIP includes MP4s, a BOM CSV, the styled Excel tracker and edit settings. The masters and earlier versions stay in `recorder/output/`. Recut is available for the last batch while the server is running.

## Verification

After `npm ci` run `npx tsc --noEmit`, `npm test`, `npm run test:playback`, `npm run test:cinema` and a clean `npm run build`. The playback fixture requires the local demo MP3. With the production build present, `node tests/cinema/owner.mjs` checks that anonymous requests fail. Run `node tests/cinema/batch.mjs` on a hardware GPU to check the two formats, FFmpeg, silent WAV mux and archive. Set `CINEMA_LIVE_TAB=1` for `npm run test:cinema` to exercise real Chrome tab capture of the isolated test page with a silent audio stream.

Before a release, record audible material on the actual desktop and phone. Check the start, five-second hook, audio, end, aspect, HUD restoration and second take. Follow the physical two-song lock-screen procedure in [AGENTS.md](../AGENTS.md). Only the owner can confirm a new stable Android baseline.
