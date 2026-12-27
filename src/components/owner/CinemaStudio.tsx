'use client';

import { useEffect, useRef, useState } from 'react';
import { Aperture, ArrowDownToLine, Dices, Film, Italic, LockKeyhole, Monitor, Shuffle, Smartphone, Square, X } from 'lucide-react';
import { getMusicPage } from '@/lib/youtubeMusic';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import type { Status, Take } from '@/owner/take';
import { isCurrentOwner, loadOwnerModule, useCreative } from './creativeAccess';
import { useOwnerCollection, suspendOwnerTheme } from './OwnerThemes';
import { fonts, hookKey, hookText, HookPill, loadStyle, matchFont, preset, treatments, treatmentStyle } from './CinemaHook';
import { checklistKey, clock, defaultCaption, loadChecklist, timing, type Song } from './cinemaQueue';
import { VIDEO_HOOK_PRESETS, type DurationPreset, type PlatformPreset } from './productionKit';
import { download, PromotePanel, QueuePanel, ReviewPanel, Toggle, type Review } from './StudioPanels';
import { runSequence, enterPhone, type Control, type Progress } from './sequence';
import styles from './OwnerCreative.module.css';

type Engine = typeof import('@/owner/take');
type Props = { id: string; requestTab: () => Promise<MediaStream>; encode: Take['encode'] };
const tabs = ['Record', 'Queue', 'Promote'] as const;
const platforms = [
  ['ig', 'Reels', '9:16'], ['shorts', 'Shorts', '9:16'], ['youtube', 'YouTube', '16:9'], ['reddit', 'Reddit', '16:9'],
] as const;
const cases = [['none', 'Aa'], ['uppercase', 'AA'], ['lowercase', 'aa']] as const;

function slug(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .slice(0, 55).replace(/^-|-$/g, '') || 'gatekeep';
}

function other(values: string[], current: string) {
  const choices = values.filter(value => value !== current);
  return choices[Math.floor(Math.random() * choices.length)];
}

function close() {
  useCreative.setState({ panel: null });
}

function Stage({ status, phone, text, look, control, progress }: {
  status: Status; phone: boolean; text: string; look: ReturnType<typeof loadStyle>; control: (command: Control) => void; progress?: Progress;
}) {
  const recording = status.phase === 'recording';
  return <>
    {recording && text && <HookPill live text={text} look={look} />}
    {recording && phone ? (
      <button type="button" className={styles.corner} aria-label="Exit phone stage" onClick={() => control('stop')} />
    ) : (
      <button type="button" className={styles.status} data-phase={status.phase}
        onClick={() => control('stop')} disabled={status.phase === 'saving'} aria-label={recording ? 'Stop recording' : 'Cancel auto-cue'}>
        {recording && <i />}<span>{status.label}</span>
        {recording ? <Square size={12} fill="currentColor" /> : <X size={13} />}
      </button>
    )}
    {progress && !(phone && recording) && status.phase !== 'saving' &&
      <div className={styles.runControls} data-live={recording}>
        <span>{progress.current}/{progress.total}</span>
        <button onClick={() => control('retry')}>Retry</button>
        <button onClick={() => control('skip')}>Skip</button>
        <button aria-pressed={progress.pause} onClick={() => control(progress.pause ? 'continue' : 'pause')}>
          {progress.pause ? 'Keep going' : 'Pause after'}
        </button>
      </div>}
  </>;
}

export default function CinemaStudio({ id, requestTab, encode }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stop = useRef<((action: Control) => void) | null>(null);
  const [engine, setEngine] = useState<Engine>();
  const [error, setError] = useState('');
  const [tab, setTab] = useState<typeof tabs[number]>('Record');
  const [songs, setSongs] = useState(loadChecklist);
  const [selection, setSelection] = useState(() => localStorageValue(checklistKey + '.selection'));
  const [autoCue, setAutoCue] = useState(true);
  const [autoDownload, setAutoDownload] = useState(true);
  const [platform, setPlatform] = useState<PlatformPreset>(() =>
    window.matchMedia('(orientation: portrait)').matches || !navigator.mediaDevices?.getDisplayMedia ? 'ig' : 'youtube');
  const [phone, setPhone] = useState(platform === 'ig');
  const [matchEach, setMatchEach] = useState(false);
  const [progress, setProgress] = useState<Progress>();
  const [duration, setDuration] = useState<DurationPreset>(() => songs.length ? 'csv' : platform === 'youtube' ? 'full' : '15');
  const [hookOn, setHookOn] = useState(true);
  const [override, setOverride] = useState<string | null>(null);
  const [look, setLook] = useState(loadStyle);
  const [live, setLive] = useState<Status | null>(null);
  const [activeHook, setActiveHook] = useState('');
  const [activeLook, setActiveLook] = useState(look);
  const [takes, setTakes] = useState<Review[]>([]);
  const [takeIndex, setTakeIndex] = useState(0);
  const last = takes[takeIndex];
  const [review, setReview] = useState(false);

  const track = usePlayerStore(s => s.currentTrack);
  const mode = usePlayerStore(s => s.visualizerMode);
  const position = usePlayerStore(s => Math.floor(s.currentTimeMs / 1000));
  const privateTheme = useOwnerCollection()?.selection;
  const selected = songs.find(s => s.id === selection) ?? songs[0];
  const row = autoCue ? selected : undefined;
  const portrait = platform === 'ig' || platform === 'shorts';
  const mobile = phone || portrait;
  const stageName = platform === 'ig' ? 'IG' : platform === 'youtube' ? 'YouTube' : platform === 'shorts' ? 'Shorts' : 'Reddit';
  const supported = mobile || (!!navigator.mediaDevices?.getDisplayMedia && typeof MediaRecorder !== 'undefined');
  const theme = getThemeMeta(row?.theme ?? mode);
  const themeName = (!row && privateTheme?.name) || theme?.name || mode;
  const title = row?.title || track.title;
  const artist = row?.artist || track.artist;
  const hook = hookText(override, row?.hook, look.treatment);
  const plan = timing(duration, row);
  const durations = [
    ['csv', row ? `CSV · ${row.durationSec}s` : 'CSV'], ['15', '15s'], ['30', '30s'],
    ['full', 'Full song'], ['manual', 'Manual'],
  ] as const;
  const cue = row || duration === 'full' ? clock(plan.start) : clock(position);
  const durationLabel = plan.seconds === null ? duration === 'full' ? 'Full song' : 'Manual' : `${plan.seconds}s`;
  const idle = live === null;

  useEffect(() => {
    const controller = new AbortController();
    loadOwnerModule<Engine>(id, 'studio', controller.signal).then(setEngine).catch(() => {
      if (!controller.signal.aborted) setError('Cinema access expired. Close and reopen to verify your account.');
    });
    return () => {
      controller.abort();
      stop.current?.('stop');
      stop.current = null;
    };
  }, [id]);

  useEffect(() => {
    const node = dialog.current;
    if (!idle || !node) return;
    if (!node.open) node.showModal();
    return () => node.close();
  }, [idle]);

  useEffect(() => {
    try { localStorage.setItem(hookKey, JSON.stringify(look)); }
    catch { setError('Browser storage unavailable. Type settings will last for this session.'); }
  }, [look]);

  function select(song: Song) {
    setSelection(song.id);
    try { localStorage.setItem(checklistKey + '.selection', song.id); } catch { /* Session only. */ }
  }

  function save(rows: Song[]) {
    setSongs(rows);
    try { localStorage.setItem(checklistKey, JSON.stringify(rows)); }
    catch { setError('Checklist storage is full. Changes are only in this session.'); }
  }

  function choosePlatform(next: PlatformPreset) {
    if (next === platform) return;
    setPlatform(next);
    if (next === 'ig' || next === 'shorts') setPhone(true);
    setDuration(next === 'youtube' ? 'full' : next === 'reddit' ? '30' : row ? 'csv' : '15');
    setError('');
  }

  function changeCue(on: boolean) {
    setAutoCue(on);
    if (!on && duration === 'csv') setDuration('15');
  }

  function start(song?: Song, batch = false) {
    if (!engine || stop.current || !isCurrentOwner(id)) return;
    if (!supported) return setError('Tab recording needs desktop Chrome or Edge.');
    const rows = batch ? songs.filter(s => !s.done) : [song];
    if (!rows.length) return;
    let display: Promise<MediaStream> | undefined;
    const orientation = portrait ? 'portrait' : 'landscape';
    // Keep this in the original click stack, before any awaits or catalog calls.
    try {
      if (!mobile) display = requestTab();
    } catch {
      setError('Tab capture unavailable. Open Cinema in desktop Chrome.');
      return;
    }
    const exitPhone = mobile ? enterPhone(orientation) : undefined;
    if (batch || song) setAutoCue(true);
    setTab('Record');
    setError('');
    setReview(false);
    setLive({ phase: 'loading', label: `Loading ${rows[0]?.title ?? track.title}…` });
    dialog.current?.close();
    let finished = false;
    let checklist = songs;
    const collected: Review[] = [];
    const control = runSequence({
      rows, batch, start: engine.startTake, display, progress: setProgress,
      setup(current) {
        if (current) select(current);
        const themeLabel = current ? getThemeMeta(current.theme)!.name : themeName;
        const label = current?.title ?? track.title;
        setActiveHook(hookOn ? hookText(override, current?.hook, look.treatment) : '');
        setActiveLook(batch && matchEach ? preset(matchFont(themeLabel), look) : look);
        return {
          ...timing(duration, current), song: current, encode, title: label, theme: current?.theme ?? mode,
          full: duration === 'full', orientation: mobile ? orientation : undefined,
          filename: `${slug(label)}-${slug(themeLabel)}-${platform}`,
          player: usePlayerStore, suspendPrivate: suspendOwnerTheme,
          spotify: (command, ms) => useSpotifyStore.getState().executePlaybackCommand(command, ms),
          search: async (q, signal) => (await getMusicPage({ q }, signal)).tracks,
          status: setLive,
        };
      },
      receive(result, current) {
        if (!result.taken || !isCurrentOwner(id) || useCreative.getState().panel !== 'cinema') return;
        let auto = false;
        if (result.file && autoDownload) {
          try {
            download(result.file);
            auto = true;
          } catch { setError('Download blocked. Save your clip below.'); }
        }
        const caption = current?.fullPost || defaultCaption(track.title, track.artist, themeName);
        collected.push({ file: result.file, audio: result.audio, caption, title: current?.title ?? track.title, auto,
          partial: result.interrupted && duration !== 'manual' });
        if (current && batch && !result.interrupted) {
          checklist = checklist.map(s => s.id === current.id ? { ...s, done: true } : s);
          save(checklist);
        }
      },
      finish(message, next) {
        finished = true;
        exitPhone?.();
        stop.current = null;
        if (!isCurrentOwner(id) || useCreative.getState().panel !== 'cinema') return;
        setLive(null);
        setProgress(undefined);
        if (message) setError(message);
        if (next) select(next);
        if (collected.length) {
          // Keep earlier file takes available in this session even if auto-download was requested.
          const kept = takes.filter(t => t.file);
          setTakes([...kept, ...collected]);
          setTakeIndex(kept.length + collected.length - 1);
          setReview(true);
        } else if (batch) setTab('Queue');
      },
    });
    if (!finished) stop.current = control;
  }

  if (live) return <Stage status={live} phone={mobile} text={activeHook} look={activeLook}
    progress={progress} control={action => stop.current?.(action)} />;

  const changeFont = (name: string) => setLook(preset(name, look));
  const done = songs.filter(s => s.done).length;
  return <dialog className={styles.panel} ref={dialog} aria-labelledby="cinema-heading" onCancel={close}
    onClick={event => { if (event.target === event.currentTarget) close(); }}
    onKeyDown={event => event.stopPropagation()}>
    <div className={styles.body}>
      <div className={styles.head}>
        <div><small>Production house</small><h2 id="cinema-heading">Gatekeep Cinema</h2></div>
        <button type="button" aria-label="Close Cinema" className={styles.icon} onClick={close}><X size={18} /></button>
      </div>
      <div className={styles.tabs} role="tablist" aria-label="Cinema">
        {tabs.map((name, i) =>
          <button type="button" role="tab" key={name} id={`tab-${name}`} aria-selected={tab === name}
            aria-controls="cinema-content" tabIndex={tab === name ? 0 : -1}
            onKeyDown={e => {
              if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
              e.preventDefault();
              const next = e.key === 'Home' ? 0 : e.key === 'End' ? 2 : (i + (e.key === 'ArrowRight' ? 1 : 2)) % 3;
              setTab(tabs[next]);
              document.getElementById(`tab-${tabs[next]}`)?.focus();
            }}
            onClick={() => setTab(name)}>{name}{name === 'Queue' && !!songs.length && <span>{done}/{songs.length}</span>}</button>)}
      </div>
      {error && <div className={styles.alert} role="alert">{error}
        <button type="button" className={styles.icon} aria-label="Dismiss error" onClick={() => setError('')}><X size={14} /></button>
      </div>}
      <div role="tabpanel" id="cinema-content" aria-labelledby={`tab-${tab}`}>
        {tab === 'Record' && (review && last ?
          <>
            {takes.length > 1 && <div className={styles.transport}>
              <button disabled={!takeIndex} onClick={() => setTakeIndex(i => i - 1)}>Prev</button>
              <small>Take {takeIndex + 1} / {takes.length}</small>
              <button disabled={takeIndex === takes.length - 1} onClick={() => setTakeIndex(i => i + 1)}>Next</button>
            </div>}
            <ReviewPanel
              key={takeIndex}
              result={last}
              error={setError}
              back={() => { setReview(false); setError(''); }}
              saveAll={takes.filter(t => t.file).length > 1 ? () => {
                takes.forEach(t => { if (t.file) download(t.file); });
              } : undefined}
            />
          </> :
          <>
            <div className={styles.console}>
              <div className={styles.monitor}>
                <div className={styles.row}>
                  <small><Aperture size={13} /> Hook preview</small>
                  <small>{portrait ? '9:16' : '16:9'}</small>
                </div>
                <div className={styles.viewfinder} style={{ backgroundImage: `url("${theme?.previewImage}")` }}>
                  {hookOn && <HookPill text={hook} look={look} />}
                </div>
                <div className={styles.ruler} aria-label="Hook timeline">
                  <div style={{ width: hookOn && hook ? '100%' : '0%' }} />
                  <span>0:00</span><span>0:01</span><span>0:02</span><span>0:03</span><span>0:04</span><span>0:05</span>
                </div>
                <div className={styles.credit}>
                  <small><LockKeyhole size={12} />{themeName}</small>
                  <h3 dir="auto">{title || 'Choose a song'}</h3>
                  <p dir="auto">{artist || 'Open Queue to import a CSV.'}</p>
                </div>
                <div className={styles.row}>
                  <Toggle label="Auto-cue CSV" value={autoCue} set={changeCue} />
                  {!mobile && <Toggle label="Auto-download" value={autoDownload} set={setAutoDownload} />}
                  {last && <button type="button" onClick={() => setReview(true)}><Film size={14} />Last take</button>}
                  {last?.file && <button type="button" onClick={() => download(last.file!)}><ArrowDownToLine size={14} />Save clip</button>}
                </div>
              </div>
              <div className={styles.controls}>
                <div className={styles.row}>
                  <small>Platform</small>
                  <div className={styles.segment} role="group" aria-label="Capture device">
                    <button aria-pressed={mobile} onClick={() => setPhone(true)}><Smartphone size={13} />Phone</button>
                    <button aria-pressed={!mobile} disabled={!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === 'undefined'} onClick={() => {
                      if (portrait) choosePlatform('youtube');
                      setPhone(false);
                    }}><Monitor size={13} />PC tab</button>
                  </div>
                </div>
                <div className={styles.segment} role="group" aria-label="Platform">
                  {platforms.map(([value, name, details]) => <button type="button" key={value}
                    aria-pressed={platform === value} onClick={() => choosePlatform(value)}>
                    {name} {details}
                  </button>)}
                </div>
                <small>Duration</small>
                <div className={styles.segment} role="group" aria-label="Duration">
                  {durations.map(([value, name]) => <button type="button" key={value}
                    disabled={value === 'csv' && !row} aria-pressed={duration === value}
                    onClick={() => setDuration(value)}>{name}</button>)}
                </div>
                <div className={styles.hookBar}>
                  <Toggle label="5s hook" value={hookOn} set={setHookOn} />
                  {override !== null && <button type="button" className={styles.reset} onClick={() => setOverride(null)}>
                    {row?.hook ? 'Use CSV hook' : 'Reset text'}
                  </button>}
                </div>
                <fieldset className={styles.editor} disabled={!hookOn}>
                  <div className={styles.segment} role="group" aria-label="POV style">
                    {treatments.map(name => <button key={name} aria-pressed={look.treatment === name}
                      onClick={() => setLook(treatmentStyle(name))}>{name === 'Glass' ? 'Glass' : 'POV ' + name}</button>)}
                  </div>
                  <div className={styles.inputRow}>
                    <select aria-label="Hook presets" value={override !== null && VIDEO_HOOK_PRESETS.includes(override) ? override : ''}
                      onChange={event => setOverride(event.target.value || null)}>
                      <option value="">{row?.hook ? 'CSV hook' : 'Choose a hook'} · 50 presets</option>
                      {VIDEO_HOOK_PRESETS.map(text => <option key={text}>{text}</option>)}
                    </select>
                    <button type="button" className={styles.icon} aria-label="Shuffle hook"
                      onClick={() => setOverride(other(VIDEO_HOOK_PRESETS, hook))}><Shuffle size={16} /></button>
                  </div>
                  <input aria-label="Hook text" type="text" dir="auto" value={override ?? hook} maxLength={100}
                    placeholder="Write a hook" onChange={e => setOverride(e.target.value)} />
                  <div className={styles.inputRow}>
                    <select aria-label="Font preset" value={look.name} onChange={e => changeFont(e.target.value)}>
                      {fonts.map(font => <option key={font.name}>{font.name}</option>)}
                    </select>
                    <button type="button" className={styles.icon} aria-label="Random font"
                      onClick={() => changeFont(other(fonts.map(f => f.name), look.name))}><Dices size={16} /></button>
                    <button type="button" onClick={() => changeFont(matchFont(themeName))}>Match Theme</button>
                  </div>
                  <div className={styles.inputRow}>
                    <div className={styles.segment} role="group" aria-label="Letter case">
                      {cases.map(([casing, sample]) =>
                        <button type="button" key={casing} aria-label={casing === 'none' ? 'As written' : casing}
                          aria-pressed={look.casing === casing} onClick={() => setLook({ ...look, casing })}>{sample}</button>)}
                    </div>
                    <button type="button" className={styles.icon} aria-label="Italic" aria-pressed={look.italic}
                      onClick={() => setLook({ ...look, italic: !look.italic })}><Italic size={15} /></button>
                    <label className={styles.size}>
                      <input type="range" min="75" max="135" step="5" aria-label="Hook size" value={look.size}
                        onChange={e => setLook({ ...look, size: Number(e.target.value) })} />
                      {look.size}%
                    </label>
                  </div>
                  <label className={styles.size}>
                    Position
                    <input type="range" min="8" max="38" aria-label="Hook position" value={look.top}
                      onChange={e => setLook({ ...look, top: Number(e.target.value) })} />
                    {look.top}%
                  </label>
                </fieldset>
              </div>
            </div>
            <div className={styles.takeBar}>
              <div>
                <output>IN {cue} · PRE {clock(plan.preRoll)} · {themeName} · {hookOn ? look.name : 'Hook off'} · {durationLabel}</output>
                <p>{mobile ? `Start Screen Recorder with audio in ${portrait ? 'portrait' : 'landscape'}. Tap bottom right to stop early.` :
                  supported ? 'Use a 16:9 window. Select This Tab and enable tab audio.' : 'Tab capture requires desktop Chrome or Edge.'}</p>
              </div>
              <button type="button" className={styles.primary} onClick={() => start(row)}
                disabled={!engine || !supported || !title || (hookOn && !hook)}>
                {mobile ? <Smartphone size={16} /> : <Monitor size={16} />}
                {!engine ? 'Verifying…' : mobile ? `Start ${stageName} Stage` : 'Record PC'}
              </button>
            </div>
          </>)}
        {tab === 'Queue' && <QueuePanel songs={songs} selected={selected} onUpload={rows => {
          save(rows);
          select(rows.find(s => s.id === selected?.id) ?? rows[0]);
          setAutoCue(true);
          setDuration('csv');
        }} onCheck={song => save(songs.map(s => s === song ? { ...s, done: !s.done } : s))}
          select={select} record={start} run={() => start(undefined, true)} matchEach={matchEach} setMatchEach={setMatchEach}
          manual={duration === 'manual'} autoCue={autoCue} setAutoCue={changeCue}
          disabled={!engine || !supported} target={`${mobile ? stageName + ' Stage' : 'PC recording'} · ${duration === 'csv' ? 'CSV' : durationLabel}`}
          error={setError} />}
        {tab === 'Promote' && <PromotePanel song={title} artist={artist} theme={themeName} />}
      </div>
    </div>
  </dialog>;
}

function localStorageValue(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
