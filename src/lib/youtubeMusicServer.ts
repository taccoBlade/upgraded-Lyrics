import { videoIdPattern, type MusicPage } from './youtubeMusic';
import type { GatekeepTrack } from '@/engine/types';

const origin = 'https://music.youtube.com';
let webClient: { version: string; until: number } | undefined;

async function clientVersion(signal: AbortSignal) {
  if (webClient && webClient.until > Date.now()) return webClient.version;
  const html = await fetch(origin, { signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]), next: { revalidate: 21600 } })
    .then(r => r.ok ? r.text() : '').catch(() => '');
  const version = html.match(/"INNERTUBE_CLIENT_VERSION"\s*:\s*"([\d.]+)"/)?.[1];
  webClient = { version: version || '1.20261209.01.00', until: Date.now() + (version ? 21600000 : 60000) };
  return webClient.version;
}

// Only public catalog requests are sent upstream. A visitor's account headers stay on this site.
async function musicRequest(endpoint: 'search' | 'browse' | 'next', payload: object, signal: AbortSignal) {
  const version = await clientVersion(signal);
  const response = await fetch(origin + '/youtubei/v1/' + endpoint + '?prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: version, hl: 'en' } }, ...payload }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('YouTube Music returned ' + response.status);
  const data = await response.json();
  if (data.error) throw new Error('YouTube Music request failed');
  return data;
}

interface Run {
  text?: string;
  navigationEndpoint?: { browseEndpoint?: { browseId?: string }; watchEndpoint?: { videoId?: string } };
}
const runsText = (runs: Run[] = []) => runs.map(run => run.text ?? '').join('').trim();
const browseId = (run?: Run) => run?.navigationEndpoint?.browseEndpoint?.browseId || '';
const artistText = (runs: Run[]) => runs.filter(run => browseId(run).startsWith('UC')).map(run => run.text).join(', ');

function artwork(renderer: any): string {
  const thumb = renderer?.musicThumbnailRenderer ?? renderer?.croppedSquareThumbnailRenderer;
  const url = thumb?.thumbnail?.thumbnails?.at(-1)?.url;
  return typeof url === 'string' && url.startsWith('https://') ? url : '';
}

function durationMs(value?: string) {
  if (!value || !/^\d{1,3}(:\d{2}){1,2}$/.test(value)) return 0;
  return value.split(':').reduce((n, part) => n * 60 + Number(part), 0) * 1000;
}

function track(id: string, title: string, artist: string, album: string, albumArt: string, duration: number): GatekeepTrack | undefined {
  if (!videoIdPattern.test(id) || !title || !artist || duration > 8 * 60_000
    || /\b(mashup|megamix|nonstop|mix tape|mixtape|remix|sped up|slowed|nightcore|karaoke|cover|reaction|fanmade|fan-made|8d audio|hour loop|1 hour|full album)\b/i.test(title)) return;
  return { id: 'ytmusic:' + id, title, artist, album, albumArt, durationMs: duration, provider: 'youtube-music',
    externalUrl: 'https://music.youtube.com/watch?v=' + id, palette: ['#0A0A0F', '#1E1B4B', '#38BDF8', '#F8FAFC'] };
}

export function parseMusicPage(data: any): MusicPage {
  const page: MusicPage = { tracks: [], albums: [] };
  const seenTracks = new Set<string>(), seenAlbums = new Set<string>();
  const addTrack = (item?: GatekeepTrack) => {
    if (item && !seenTracks.has(item.id)) { seenTracks.add(item.id); page.tracks.push(item); }
  };
  function addAlbum(id: string, title: string, artist: string, cover: string) {
    if (!/^(MPRE|VL)/.test(id) || !title || seenAlbums.has(id)
      || (id.startsWith('VL') && /\b(mashup|megamix|nonstop|mixtape|karaoke|fanmade|fan-made|1 hour)\b/i.test(title))) return;
    seenAlbums.add(id);
    page.albums.push({ id, title, artist, artwork: cover, releaseType: id.startsWith('VL') ? 'PLAYLIST' : 'ALBUM' });
  }
  const root = data.contents;
  const layout = root?.twoColumnBrowseResultsRenderer;
  const tab = (root?.tabbedSearchResultsRenderer ?? root?.singleColumnBrowseResultsRenderer ?? layout)
    ?.tabs?.find((t: any) => t.tabRenderer?.content)?.tabRenderer.content;
  const sections = (layout?.secondaryContents ?? tab)?.sectionListRenderer?.contents ?? [];
  const header = tab?.sectionListRenderer?.contents?.find((s: any) => s.musicResponsiveHeaderRenderer)?.musicResponsiveHeaderRenderer;
  const release = runsText(header?.title?.runs);
  const artist = artistText(header?.straplineTextOne?.runs ?? []);
  const cover = artwork(header?.thumbnail);
  const continuationShelf = data.continuationContents?.musicShelfContinuation ?? data.continuationContents?.musicPlaylistShelfContinuation;
  const actionItems = (data.onResponseReceivedActions ?? []).flatMap(
    (action: any) => action.appendContinuationItemsAction?.continuationItems ?? [],
  );
  const shelves = continuationShelf ? [continuationShelf]
    : actionItems.length ? [{ contents: actionItems }]
    : sections.flatMap((s: any) => {
      const shelf = s.musicPlaylistShelfRenderer ?? s.musicShelfRenderer ?? (!layout && s.musicCarouselShelfRenderer);
      return shelf ? [shelf] : [];
    });
  for (const shelf of shelves) {
    for (const entry of shelf.contents ?? []) {
      const row = entry.musicResponsiveListItemRenderer;
      const tile = entry.musicTwoRowItemRenderer;
      if (row) {
        const columns: Run[][] = (row.flexColumns ?? []).map((c: any) => c.musicResponsiveListItemFlexColumnRenderer?.text?.runs ?? []);
        const title = runsText(columns[0]);
        const meta = columns.slice(1).flat();
        const album = meta.find(run => browseId(run).startsWith('MPRE'));
        const artistName = artistText(meta) || artist || meta[0]?.text || '';
        const art = artwork(row.thumbnail) || cover;
        const duration = meta.map(run => durationMs(run.text)).find(Boolean)
          || durationMs(runsText(row.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs));
        const endpoint = columns[0]?.[0]?.navigationEndpoint?.watchEndpoint as
          | { videoId?: string; watchEndpointMusicSupportedConfigs?: { watchEndpointMusicConfig?: { musicVideoType?: string } } }
          | undefined;
        const videoType = endpoint?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType;
        if (!videoType || videoType === 'MUSIC_VIDEO_TYPE_ATV' || videoType === 'MUSIC_VIDEO_TYPE_OMV') {
          addTrack(track(row.playlistItemData?.videoId ?? endpoint?.videoId ?? '',
            title, artistName, album?.text || release, art, duration));
        }
        if (album) addAlbum(browseId(album), album.text || '', artistName, art);
        addAlbum(browseId(row) || browseId(columns[0]?.[0]), title, artistName, art);
      } else if (tile) {
        const title = runsText(tile.title?.runs), meta = tile.subtitle?.runs ?? [];
        const art = artwork(tile.thumbnailRenderer), ep = tile.navigationEndpoint;
        addAlbum(ep?.browseEndpoint?.browseId || '', title, runsText(meta), art);
        addTrack(track(ep?.watchEndpoint?.videoId || '', title, artistText(meta) || meta[0]?.text || '', '', art, 0));
      }
      const token = entry.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
      if (token) page.continuation = token;
    }
    page.continuation ??= shelf.continuations?.[0]?.nextContinuationData?.continuation;
  }
  return page;
}

export async function musicCatalog(params: URLSearchParams, signal: AbortSignal): Promise<MusicPage> {
  const q = params.get('q'), browse = params.get('browse'), continuation = params.get('continuation');
  const endpoint = q ? 'search' : 'browse';
  const filter = params.get('type') === 'playlists'
    ? 'EgeKAQQoADgBahIQAxAEEAkQDhAKEAUQERAQEBU%3D'
    : 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D';
  const body = continuation ? { continuation } : q ? { query: q, params: filter } : { browseId: browse || 'FEmusic_home' };
  const page = parseMusicPage(await musicRequest(endpoint, body, signal));
  // A signed-out home page can consist entirely of curated playlists.
  if (!q && !browse && !continuation && !page.tracks.length && page.albums.length) {
    const first = await musicRequest('browse', { browseId: page.albums[0].id }, signal);
    page.tracks = parseMusicPage(first).tracks.slice(0, 24);
  }
  return page;
}

async function watchTabs(videoId: string, signal: AbortSignal, radio = false) {
  const result = await musicRequest('next', { videoId, ...(radio && { playlistId: 'RDAMVM' + videoId }) }, signal);
  return result.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs ?? [];
}

export async function musicRadio(videoId: string, signal: AbortSignal): Promise<MusicPage> {
  const tabs = await watchTabs(videoId, signal, true);
  const entries = tabs[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents ?? [];
  const tracks: GatekeepTrack[] = [];
  for (const entry of entries) {
    const row = entry.playlistPanelVideoRenderer;
    if (!row || row.videoId === videoId) continue;
    const meta = row.longBylineText?.runs ?? [];
    const art = row.thumbnail?.thumbnails?.at(-1)?.url;
    const item = track(row.videoId, runsText(row.title?.runs), artistText(meta) || runsText(row.shortBylineText?.runs),
      meta.find((run: Run) => browseId(run).startsWith('MPRE'))?.text || '', art || '', durationMs(runsText(row.lengthText?.runs)));
    if (item) tracks.push(item);
  }
  return { tracks, albums: [] };
}

export async function musicPlainLyrics(videoId: string, signal: AbortSignal): Promise<string> {
  const tabs = await watchTabs(videoId, signal);
  const id = tabs.map((t: any) => t.tabRenderer?.endpoint?.browseEndpoint?.browseId).find((s: unknown) => typeof s === 'string' && s.startsWith('MPLY'));
  if (!id) return '';
  const page = await musicRequest('browse', { browseId: id }, signal);
  return (page.contents?.sectionListRenderer?.contents ?? [])
    .map((s: any) => runsText(s.musicDescriptionShelfRenderer?.description?.runs)).filter(Boolean).join('\n');
}
