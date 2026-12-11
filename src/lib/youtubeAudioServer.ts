import 'server-only';

const agent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
let visitor: { value: string; expires: number } | undefined;
type AudioSources = { file?: { url: URL; size: number }; hls?: URL; trackId?: string };
type AudioPlaylist = { content: string; segments: URL[] };
const streams = new Map<string, { sources: AudioSources; expires: number }>();
const playlists = new Map<string, { playlist: AudioPlaylist; expires: number }>();
const ttl = 4 * 60_000;

function mediaUrl(value: string, base?: URL) {
  const url = new URL(value, base);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.googlevideo.com') ||
    url.port || url.username || url.password) throw new Error('Unexpected music media host.');
  return url;
}

export function fetchAudioMedia(url: URL, signal: AbortSignal) {
  return fetch(url, {
    headers: { 'User-Agent': agent }, redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]), cache: 'no-store',
  });
}

async function visitorId(signal: AbortSignal): Promise<string> {
  if (visitor && visitor.expires > Date.now()) return visitor.value;
  const response = await fetch('https://music.youtube.com', {
    headers: { 'User-Agent': agent }, signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]), cache: 'no-store',
  });
  if (!response.ok) throw new Error('Music catalog is unavailable.');
  const value = (await response.text()).match(/"VISITOR_DATA":"([^"]+)"/)?.[1];
  if (!value) throw new Error('Could not establish a music session.');
  visitor = { value, expires: Date.now() + 10 * 60_000 };
  return value;
}

export async function resolveYouTubeAudio(videoId: string, signal: AbortSignal) {
  const cached = streams.get(videoId);
  if (cached && cached.expires > Date.now()) return cached.sources;
  const visitorData = await visitorId(signal);
  const client = {
    clientName: 'VISIONOS', clientVersion: '1.02', deviceMake: 'Apple', deviceModel: 'RealityDevice17,1',
    userAgent: agent, osName: 'visionOS', osVersion: '26.5.23O471', hl: 'en', gl: 'US', visitorData,
  };
  const response = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', 'User-Agent': agent, 'X-YouTube-Client-Name': '101',
      'X-YouTube-Client-Version': '1.02', 'X-Goog-Visitor-Id': visitorData, Origin: 'https://www.youtube.com',
    },
    body: JSON.stringify({ context: { client }, videoId, contentCheckOk: true, racyCheckOk: true }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]), cache: 'no-store',
  });
  if (!response.ok) throw new Error(`YouTube player HTTP ${response.status}`);
  const data = await response.json();
  if (data.playabilityStatus?.status !== 'OK') {
    const status = data.playabilityStatus?.status;
    throw new Error(`YouTube player status: ${typeof status === 'string' && /^[A-Z_]{1,40}$/.test(status) ? status : 'UNKNOWN'}`);
  }
  const formats: Array<{ itag?: number; url?: string; contentLength?: string; audioTrack?: { id?: string; audioIsDefault?: boolean } }> =
    data.streamingData?.adaptiveFormats ?? [];
  const format = [140, 139].map(itag => {
    const choices = formats.filter(item => item.itag === itag && item.url && item.contentLength);
    return choices.find(item => item.audioTrack?.audioIsDefault) ?? choices[0];
  }).find(Boolean);
  const size = Number(format?.contentLength);
  const manifest = data.streamingData?.hlsManifestUrl;
  const sources: AudioSources = {};
  if (format?.url && Number.isSafeInteger(size) && size > 0) sources.file = { url: mediaUrl(format.url), size };
  if (typeof manifest === 'string') sources.hls = mediaUrl(manifest);
  sources.trackId = format?.audioTrack?.id;
  if (!sources.file && !sources.hls) throw new Error('No playable audio stream was found.');
  streams.set(videoId, { sources, expires: Date.now() + ttl });
  if (streams.size > 128) streams.delete(streams.keys().next().value!);
  return sources;
}

async function readPlaylist(url: URL, signal: AbortSignal) {
  const response = await fetchAudioMedia(url, signal);
  if (!response.ok) throw new Error(`YouTube playlist HTTP ${response.status}`);
  const body = await response.text();
  if (!body.startsWith('#EXTM3U')) throw new Error('Invalid YouTube audio playlist.');
  return body.split(/\r?\n/).map(line => line.trim());
}

export async function resolveAudioPlaylist(videoId: string, signal: AbortSignal) {
  const cached = playlists.get(videoId);
  if (cached && cached.expires > Date.now()) return cached.playlist;
  const { hls, trackId } = await resolveYouTubeAudio(videoId, signal);
  if (!hls) return null;
  const master = await readPlaylist(hls, signal);
  const renditions = master.filter(line => line.startsWith('#EXT-X-MEDIA:') &&
    /(?:[:,])TYPE=AUDIO(?:,|$)/.test(line) && line.includes('GROUP-ID="234"') && line.includes('URI="'));
  const rendition = (trackId && renditions.find(line => line.includes(`YT-EXT-AUDIO-CONTENT-ID="${trackId}"`)))
    || renditions.find(line => /,DEFAULT=YES(?:,|$)/.test(line)) || renditions[0];
  const uri = rendition?.match(/(?:[:,])URI="([^"]+)"/)?.[1];
  if (!uri) return null;
  const media = mediaUrl(uri, hls);
  const lines = await readPlaylist(media, signal);
  const segments: URL[] = [];
  const content: string[] = [];
  for (const line of lines) {
    if (!line) continue;
    if (!line.startsWith('#')) {
      const index = segments.push(mediaUrl(line, media)) - 1;
      content.push(`/api/music/stream?videoId=${videoId}&segment=${index}`);
    } else if (/^#(?:EXTM3U$|EXTINF:|EXT-X-(?:VERSION:|PLAYLIST-TYPE:|TARGETDURATION:|MEDIA-SEQUENCE:|DISCONTINUITY$|ENDLIST$))/.test(line)) {
      content.push(line);
    } else if (/^#EXT-X-(?:KEY|MAP|BYTERANGE|PART|SKIP):/.test(line)) {
      throw new Error('Unsupported YouTube audio playlist.');
    }
  }
  if (!segments.length || !content.includes('#EXT-X-ENDLIST')) throw new Error('Incomplete YouTube audio playlist.');
  const playlist = { content: content.join('\n') + '\n', segments };
  playlists.set(videoId, { playlist, expires: Date.now() + ttl });
  if (playlists.size > 128) playlists.delete(playlists.keys().next().value!);
  return playlist;
}
