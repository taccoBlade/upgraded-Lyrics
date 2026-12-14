import 'server-only';

const VISIONOS_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const IOS_UA = 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';
const ANDROID_UA = 'com.google.android.youtube/20.10.38 (Linux; U; Android 15) gzip';

let visitor: { value: string; expires: number } | undefined;
type AudioSources = { file?: { url: URL; size: number }; hls?: URL; trackId?: string; userAgent: string };
type AudioPlaylist = { content: string; segments: URL[]; userAgent: string };
const streams = new Map<string, { sources: AudioSources; expires: number }>();
const playlists = new Map<string, { playlist: AudioPlaylist; expires: number }>();
const ttl = 4 * 60_000;

function mediaUrl(value: string, base?: URL) {
  const url = new URL(value, base);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.googlevideo.com') ||
    url.port || url.username || url.password) throw new Error('Unexpected music media host.');
  return url;
}

export function fetchAudioMedia(url: URL, signal: AbortSignal, userAgent = VISIONOS_UA) {
  return fetch(url, {
    headers: { 'User-Agent': userAgent }, redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]), cache: 'no-store',
  });
}

async function visitorId(signal: AbortSignal): Promise<string> {
  if (visitor && visitor.expires > Date.now()) return visitor.value;
  const response = await fetch('https://music.youtube.com', {
    headers: { 'User-Agent': VISIONOS_UA }, signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]), cache: 'no-store',
  });
  if (!response.ok) throw new Error('Music catalog is unavailable.');
  const value = (await response.text()).match(/"VISITOR_DATA":"([^"]+)"/)?.[1];
  if (!value) throw new Error('Could not establish a music session.');
  visitor = { value, expires: Date.now() + 10 * 60_000 };
  return value;
}

async function queryInnertubePlayer(
  videoId: string,
  client: Record<string, unknown>,
  headers: Record<string, string>,
  signal: AbortSignal
): Promise<AudioSources | null> {
  const response = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ context: { client }, videoId, contentCheckOk: true, racyCheckOk: true }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(6500)]),
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const data = await response.json();
  if (data.playabilityStatus?.status !== 'OK') return null;

  const formats: Array<{ itag?: number; url?: string; contentLength?: string; audioTrack?: { id?: string; audioIsDefault?: boolean } }> =
    data.streamingData?.adaptiveFormats ?? [];
  const format = [140, 139].map(itag => {
    const choices = formats.filter(item => item.itag === itag && item.url && item.contentLength);
    return choices.find(item => item.audioTrack?.audioIsDefault) ?? choices[0];
  }).find(Boolean);
  const size = Number(format?.contentLength);
  const manifest = data.streamingData?.hlsManifestUrl;
  const sources: AudioSources = { userAgent: String(client.userAgent || VISIONOS_UA) };
  if (format?.url && Number.isSafeInteger(size) && size > 0) sources.file = { url: mediaUrl(format.url), size };
  if (typeof manifest === 'string') sources.hls = mediaUrl(manifest);
  sources.trackId = format?.audioTrack?.id;
  if (!sources.file && !sources.hls) return null;
  return sources;
}

export async function resolveYouTubeAudio(videoId: string, signal: AbortSignal) {
  const cached = streams.get(videoId);
  if (cached && cached.expires > Date.now()) return cached.sources;
  const visitorData = await visitorId(signal).catch(() => undefined);

  const candidates: Array<{ client: Record<string, unknown>; headers: Record<string, string> }> = [
    {
      client: {
        clientName: 'IOS', clientVersion: '20.10.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2',
        userAgent: IOS_UA, osName: 'iPhone OS', osVersion: '18.3.2', hl: 'en', gl: 'US',
        ...(visitorData ? { visitorData } : {}),
      },
      headers: {
        'User-Agent': IOS_UA, 'X-YouTube-Client-Name': '5', 'X-YouTube-Client-Version': '20.10.4',
        ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
      },
    },
    {
      client: {
        clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 35,
        userAgent: ANDROID_UA, osName: 'Android', osVersion: '15', hl: 'en', gl: 'US',
        ...(visitorData ? { visitorData } : {}),
      },
      headers: {
        'User-Agent': ANDROID_UA, 'X-YouTube-Client-Name': '3', 'X-YouTube-Client-Version': '20.10.38',
        ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
      },
    },
    {
      client: {
        clientName: 'VISIONOS', clientVersion: '1.02', deviceMake: 'Apple', deviceModel: 'RealityDevice17,1',
        userAgent: VISIONOS_UA, osName: 'visionOS', osVersion: '26.5.23O471', hl: 'en', gl: 'US',
        ...(visitorData ? { visitorData } : {}),
      },
      headers: {
        'User-Agent': VISIONOS_UA, 'X-YouTube-Client-Name': '101', 'X-YouTube-Client-Version': '1.02',
        Origin: 'https://www.youtube.com', ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
      },
    },
  ];

  let sources: AudioSources | null = null;
  for (const cfg of candidates) {
    if (signal.aborted) break;
    sources = await queryInnertubePlayer(videoId, cfg.client, cfg.headers, signal).catch(() => null);
    if (sources) break;
  }
  if (!sources) throw new Error('No playable audio stream was found.');

  streams.set(videoId, { sources, expires: Date.now() + ttl });
  if (streams.size > 128) streams.delete(streams.keys().next().value!);
  return sources;
}

async function readPlaylist(url: URL, userAgent: string, signal: AbortSignal) {
  const response = await fetchAudioMedia(url, signal, userAgent);
  if (!response.ok) throw new Error(`YouTube playlist HTTP ${response.status}`);
  const body = await response.text();
  if (!body.startsWith('#EXTM3U')) throw new Error('Invalid YouTube audio playlist.');
  return body.split(/\r?\n/).map(line => line.trim());
}

export async function resolveAudioPlaylist(videoId: string, signal: AbortSignal) {
  const cached = playlists.get(videoId);
  if (cached && cached.expires > Date.now()) return cached.playlist;
  const { hls, trackId, userAgent } = await resolveYouTubeAudio(videoId, signal);
  if (!hls) return null;
  const master = await readPlaylist(hls, userAgent, signal);
  const renditions = master.filter(line => line.startsWith('#EXT-X-MEDIA:') &&
    /(?:[:,])TYPE=AUDIO(?:,|$)/.test(line) && line.includes('GROUP-ID="234"') && line.includes('URI="'));
  const rendition = (trackId && renditions.find(line => line.includes(`YT-EXT-AUDIO-CONTENT-ID="${trackId}"`)))
    || renditions.find(line => /,DEFAULT=YES(?:,|$)/.test(line)) || renditions[0];
  const uri = rendition?.match(/(?:[:,])URI="([^"]+)"/)?.[1];
  if (!uri) return null;
  const media = mediaUrl(uri, hls);
  const lines = await readPlaylist(media, userAgent, signal);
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
  const playlist = { content: content.join('\n') + '\n', segments, userAgent };
  playlists.set(videoId, { playlist, expires: Date.now() + ttl });
  if (playlists.size > 128) playlists.delete(playlists.keys().next().value!);
  return playlist;
}
