'use client';

import { youtubeVideoId } from '@/lib/youtubeMusic';
import { memo, useEffect, useRef, useState } from 'react';
import { preconnect } from 'react-dom';
import { BookmarkPlus, Check, Heart, ListEnd, ListPlus, MoreHorizontal, Play, Volume2 } from 'lucide-react';
import type { GatekeepTrack } from '@/engine/types';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { usePlayerStore } from '@/stores/usePlayerStore';
import { triggerHaptic } from '@/lib/haptics';
import { Cover, duration } from './CatalogDialog';
import styles from './Catalog.module.css';

export function QueueActions({ track, archive = false }: { track: GatekeepTrack; archive?: boolean }) {
  const [notice, setNotice] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  function enqueue(next: boolean) {
    triggerHaptic('light');
    const player = usePlayerStore.getState();
    if (next) player.playNext(track);
    else player.addToQueue(track);
    setNotice(next ? 'Playing next' : 'Added to queue');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(''), 1400);
  }
  return <>
    {!archive && <button className={styles.icon} type="button" onClick={() => enqueue(true)}
      title="Play next" aria-label={`Play ${track.title} next`}>
      {notice === 'Playing next' ? <Check size={16} className="text-lime-300" /> : <ListEnd size={16} />}
    </button>}
    <button className={styles.icon} type="button" onClick={() => enqueue(false)}
      title="Add to queue" aria-label={`Add ${track.title} to queue`}>
      {notice === 'Added to queue' ? <Check size={16} className="text-lime-300" /> : <ListPlus size={16} />}
    </button>
    <span className="sr-only" role="status">{notice}</span>
  </>;
}

interface RowProps {
  track: GatekeepTrack;
  index: number;
  onPlay: (track: GatekeepTrack, index: number) => void;
  archive?: boolean;
  detail?: string;
}

function SaveToPlaylist({track}:{track:GatekeepTrack}){
  const [open,setOpen]=useState(false), [notice,setNotice]=useState('');
  const lists=useLibraryStore(s=>s.playlists);
  async function save(id:string){
    try{
      const store=useLibraryStore.getState();
      const selected=id==='new'?await store.createPlaylist(track.album||track.title):lists.find(l=>l.id===id);
      if(!selected)return;
      await store.addTracksToPlaylist(selected.id,[track]);
      setNotice('Saved to '+selected.title);setOpen(false);
    }catch{setNotice('Could not save. Try again.');}
  }
  return <span className="relative"><button className={styles.icon} type="button" title="Save to playlist" aria-label={'Save '+track.title+' to playlist'} aria-expanded={open} onClick={()=>setOpen(!open)}><BookmarkPlus size={15}/></button>
    {open&&<select autoFocus className="absolute right-0 bottom-0 z-10 max-w-48 bg-neutral-900 p-2 text-sm" aria-label="Save to playlist" value="" onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setOpen(false);}}} onChange={e=>void save(e.target.value)}>
      <option value="" disabled>Select playlist</option><option value="new">New playlist · {track.album||track.title}</option>{lists.map(l=><option key={l.id} value={l.id}>{l.title}</option>)}
    </select>}<span role="status" className="sr-only">{notice}</span></span>;
}

export const TrackRow = memo(function TrackRow({ track, index, onPlay, archive, detail }: RowProps) {
  const [expanded, setExpanded] = useState(false);
  const active = usePlayerStore(s => s.isPlaying && s.currentTrack.id === track.id);
  const liked = useLibraryStore(s => !archive && s.isFavourite(track.id));
  const playable = !!(youtubeVideoId(track.id) || track.audioSrc || track.stream?.streamUrl) && track.stream?.isPermitted !== false;
  function warmConnection() {
    const src = track.audioSrc || track.stream?.streamUrl;
    if (!playable || !src?.startsWith('https://')) return;
    try {
      preconnect(new URL(src).origin, { crossOrigin: 'anonymous' });
    } catch { /* An imported recording may have an incomplete URL. */ }
  }
  return <div className={styles.track}>
    <button type="button" className={styles.trackMain} data-search-result disabled={!playable} onClick={() => onPlay(track, index)}
      onPointerEnter={warmConnection} onFocus={warmConnection}
      aria-label={`${playable ? 'Play' : 'Unavailable'} ${track.title} by ${track.artist}`}>
      <span className={styles.index}>
        <span>{active ? <Volume2 size={15} className="text-lime-300" aria-label="Playing" /> : String(index + 1).padStart(2, '0')}</span>
        {playable && <Play size={12} fill="currentColor" />}
      </span>
      {!archive && <Cover src={track.albumArt} />}
      <span className={styles.trackInfo}><strong className={active ? '!text-lime-300' : undefined}>{track.title}</strong>
        <small>{detail || track.artist}{!archive && track.album && <span className={styles.mobileAlbum}> · {track.album}</span>}</small>
      </span>
      {!archive && <span className={styles.albumColumn}>{track.album}</span>}
      <span className={styles.time}>{duration(track.durationMs)}</span>
    </button>
    {playable && <>
      {!archive && <button className={styles.more} type="button" aria-expanded={expanded}
        aria-label={`Actions for ${track.title}`} onClick={() => setExpanded(!expanded)}><MoreHorizontal size={18} /></button>}
      <div className={styles.rowActions}>
        <button className={styles.icon} type="button" title="Play song" aria-label={`Play ${track.title}`}
          onClick={() => onPlay(track, index)}>
          <Play size={14} fill="currentColor" />
        </button>
        {!archive && <button className={styles.icon} type="button" aria-pressed={liked}
          aria-label={`${liked ? 'Remove' : 'Add'} ${track.title} ${liked ? 'from' : 'to'} Library`}
          title={liked ? 'In Library (Liked Songs)' : 'Add to Library'}
          onClick={() => { triggerHaptic('light'); void useLibraryStore.getState().toggleFavourite(track); }}>
          <Heart size={15} className={liked ? 'text-lime-300' : undefined} fill={liked ? 'currentColor' : 'none'} />
        </button>}
        {!archive && <SaveToPlaylist track={track} />}<QueueActions track={track} archive={archive} />
      </div>
    </>}
  </div>;
});
