import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Check, ChevronLeft, ChevronRight, Copy, FileUp, Film, LockKeyhole, Share2, Video } from 'lucide-react';
import { getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import { clock, maxCsvBytes, parseSongs, type Song } from './cinemaQueue';
import { buildYouTubePack, CREATOR_DM_TEMPLATE, EXCEL_HANDOVER_PROMPT, REDDIT_DRAFTS, STORY_POLL_IDEAS } from './productionKit';
import styles from './OwnerCreative.module.css';

export function CopyButton({ label, value, short = false }: { label: string; value: string; short?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  return <>
    <button type="button" aria-label={label} title={label} onClick={copy} className={short ? styles.icon : ''}>
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {!short && <span aria-live="polite">{copied ? 'Copied' : label}</span>}
    </button>
    {failed && <label className={styles.fallback}>Select and copy
      <textarea aria-label={label + ' text'} value={value} readOnly onFocus={e => e.target.select()} />
    </label>}
  </>;
}

export function Toggle({ label, value, set, disabled = false }: {
  label: string; value: boolean; set: (value: boolean) => void; disabled?: boolean;
}) {
  return <button type="button" role="switch" aria-checked={value} className={styles.toggle}
    disabled={disabled} onClick={() => set(!value)}><i />{label}</button>;
}

export function QueuePanel({ songs, selected, onUpload, onCheck, select, record, run, manual, matchEach, setMatchEach, autoCue, setAutoCue, disabled, target, error }: {
  songs: Song[]; selected?: Song; onUpload: (songs: Song[]) => void; onCheck: (song: Song) => void;
  select: (song: Song) => void; record: (song: Song) => void; autoCue: boolean; setAutoCue: (on: boolean) => void;
  disabled: boolean; target: string; error: (message: string) => void;
  run: () => void; manual: boolean; matchEach: boolean; setMatchEach: (on: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const activeRow = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<'All' | 'Left' | 'Done'>('All');
  const [reading, setReading] = useState(false);
  const filtered = songs.filter(song => filter === 'All' || (filter === 'Done') === song.done);
  const left = songs.filter(song => !song.done).length;
  const index = selected ? filtered.indexOf(selected) : -1;

  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: 'nearest' });
  }, [selected?.id, filter]);

  async function upload(file: File) {
    setReading(true);
    try {
      if (file.size > maxCsvBytes) throw new Error('Choose a CSV under 2 MB.');
      const rows = parseSongs(await file.text(), songs);
      error('');
      onUpload(rows);
      setFilter('All');
    } catch (e) {
      error(e instanceof Error ? e.message : 'Could not read this CSV.');
    } finally {
      setReading(false);
    }
  }

  return <div className={styles.stack}>
    <div className={styles.row}>
      <input ref={input} type="file" hidden accept=".csv,text/csv" aria-label="Song CSV"
        onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void upload(file);
        }} />
      <button type="button" disabled={reading} onClick={() => input.current?.click()}>
        <FileUp size={15} />{songs.length ? 'Replace CSV' : 'Load song CSV'}
      </button>
      <CopyButton label="Copy Excel Prompt" value={EXCEL_HANDOVER_PROMPT} />
    </div>
    {!songs.length ? <div className={styles.empty}>
      <Film size={32} strokeWidth={1.3} />
      <h3>Prepare a shoot</h3>
      <p>Import a UTF-8 CSV with one song, cue and theme per row. The Excel prompt creates a 30-song pack.</p>
    </div> : <>
      <div className={styles.row}>
        <div className={styles.segment} role="group" aria-label="Filter checklist">
          {(['All', 'Left', 'Done'] as const).map(f =>
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</button>)}
        </div>
        <Toggle label="Auto-cue CSV" value={autoCue} set={setAutoCue} />
      </div>
      <p>{autoCue ? `Tap a song to start ${target}. Use Prev or Next to browse.` : 'Select a song, then choose Record selected.'}</p>
      <div className={styles.list}>
        {!filtered.length && <p>No songs in this filter.</p>}
        {filtered.map(song => <div key={song.id} ref={song === selected ? activeRow : null}
          className={styles.song} data-selected={song === selected}>
          <input type="checkbox" checked={song.done} aria-label={`Mark ${song.title} done`}
            onChange={() => onCheck(song)} />
          <button type="button" className={styles.songName} disabled={autoCue && disabled}
            onClick={() => autoCue ? record(song) : select(song)}
            aria-label={`${autoCue ? 'Record' : 'Select'} ${song.title} by ${song.artist}`}>
            {autoCue && <Video size={15} />}
            <span><strong>{song.title}</strong><small>{song.artist} · {clock(song.startSec)}</small></span>
          </button>
          <span className={styles.themeTag}>{getThemeMeta(song.theme)?.name}</span>
          <CopyButton short label={`Copy song · ${song.title}`} value={`${song.title} ${song.artist}`} />
          <CopyButton short label={`Copy IG caption + 5 hashtags · ${song.title}`} value={song.fullPost} />
        </div>)}
      </div>
      {selected && <>
        <div className={styles.row}>
          <div className={styles.credit}><strong>{selected.title}</strong>
            <small><LockKeyhole size={12} />{getThemeMeta(selected.theme)?.name} · {clock(selected.startSec)} · {selected.durationSec}s</small>
          </div>
          <div className={styles.actions}>
            <CopyButton label="Copy song" value={`${selected.title} ${selected.artist}`} />
            <CopyButton label="IG caption + 5 tags" value={selected.fullPost} />
          </div>
        </div>
        <div className={styles.transport}>
          <button type="button" disabled={index <= 0} onClick={() => select(filtered[index - 1])}><ChevronLeft size={15} />Prev</button>
          <button type="button" className={styles.primary} onClick={() => record(selected)} disabled={disabled || index < 0}>
            Record selected
          </button>
          <button type="button" disabled={index >= filtered.length - 1} onClick={() => select(filtered[index + 1])}>Next<ChevronRight size={15} /></button>
        </div>
      </>}
      <div className={styles.row}>
        <Toggle label="Match font per song" value={matchEach} set={setMatchEach} />
        <button type="button" onClick={run} disabled={!left || disabled || manual}>Run remaining ({left})</button>
      </div>
      <p>{manual ? 'Choose a timed duration in Record for automatic runs.' :
        'Runs unchecked songs in order. Completed takes are checked automatically. Stop to review or resume later.'}</p>
    </>}
  </div>;
}

export function PromotePanel({ song, artist, theme }: { song: string; artist: string; theme: string }) {
  const pack = buildYouTubePack(song, artist, theme);
  return <div className={styles.stack}>
    <div className={styles.promo}>
      <div><small>YouTube</small><h3>{pack.title}</h3></div>
      <div className={styles.actions}>
        <CopyButton label="Title" value={pack.title} />
        <CopyButton label="Description" value={pack.description} />
        <CopyButton label="Copy pack" value={pack.title + '\n\n' + pack.description} />
      </div>
    </div>
    <small>Reddit drafts</small>
    {REDDIT_DRAFTS.map(draft => <div key={draft.sub} className={styles.promo} role="group" aria-label={draft.sub}>
      <details>
        <summary>{draft.sub}</summary>
        <h4>{draft.title}</h4><p>{draft.body}</p><p>{draft.firstComment}</p>
      </details>
      <p>{draft.note} <a href={`https://www.reddit.com/${draft.sub}/`} rel="noreferrer" target="_blank">Rules</a></p>
      <div className={styles.actions}>
        <CopyButton label="Title" value={draft.title} />
        <CopyButton label="Body" value={draft.body} />
        <CopyButton label="1st Comment" value={draft.firstComment} />
      </div>
    </div>)}
    <div className={styles.promo}>
      <div><small>Creator DM</small><h3>Music edit pages · 5k–100k</h3></div>
      <CopyButton label="Copy DM template" value={CREATOR_DM_TEMPLATE} />
    </div>
    <small>IG Story polls</small>
    {STORY_POLL_IDEAS.map(poll => <div className={styles.row} key={poll}>
      <p>{poll}</p><CopyButton label="Copy poll" value={poll} />
    </div>)}
  </div>;
}

export function download(file: File) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
}

export type Review = { file?: File; audio?: boolean; caption: string; title: string; auto: boolean; partial?: boolean };

export function ReviewPanel({ result, back, error, saveAll }: {
  result: Review; back: () => void; error: (message: string) => void; saveAll?: () => void;
}) {
  const [url, setUrl] = useState('');
  const { file, caption, audio } = result;
  useEffect(() => {
    if (!file) return;
    const temp = URL.createObjectURL(file);
    setUrl(temp);
    return () => URL.revokeObjectURL(temp);
  }, [file]);

  async function share() {
    if (!file) return;
    try {
      if (!navigator.share || (navigator.canShare && !navigator.canShare({ files: [file] }))) {
        return error('File sharing is unavailable here. Save the clip to share it.');
      }
      await navigator.share({ files: [file] });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) error('Share failed. Save the clip and try again.');
    }
  }

  return <div className={styles.stack}>
    {result.partial && <p role="status">Take stopped early. Check the ending before sharing.</p>}
    {file ? <>
      {url && <video className={styles.video} src={url} aria-label="Recorded clip" controls playsInline preload="metadata" muted={false} />}
      <div className={styles.row}>
        <div className={styles.credit}><strong>{file.name}</strong><small>
          {(file.size / 1048576).toFixed(1)} MB{result.auto ? ' · Auto-download sent — click Save again if blocked' : ''}
        </small></div>
        <span className={styles.badge}>{audio ? 'Audio track' : 'Silent'}</span>
      </div>
      {!audio && <p>For audio, enable “Also share tab audio” in the browser picker.</p>}
    </> : <div className={styles.empty}>
      <Check size={26} /><h3>{result.title}</h3>
      <p>Stage finished. Stop your phone’s screen recorder and trim to the cue in Photos.</p>
    </div>}
    <p>{caption}</p>
    <div className={styles.actions}>
      {file && <>
        <button type="button" onClick={() => download(file)} className={styles.primary}>
          <ArrowDownToLine size={16} />{result.auto ? 'Save again' : 'Save clip'}
        </button>
        {saveAll && <button type="button" onClick={saveAll}><ArrowDownToLine size={15} />Save all</button>}
        <button type="button" onClick={share}><Share2 size={15} />Share</button>
      </>}
      <CopyButton label="Copy IG caption + 5 tags" value={caption} />
      <button type="button" onClick={back}>New take</button>
    </div>
  </div>;
}
