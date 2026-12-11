import 'server-only';

const agent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
let visitor: { value: string; expires: number } | undefined;
const streams = new Map<string, { url: string; size: number; expires: number }>();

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
  if (cached && cached.expires > Date.now()) return cached;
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
  if (!response.ok) throw new Error('Music stream is unavailable.');
  const data = await response.json();
  if (data.playabilityStatus?.status !== 'OK') throw new Error('This recording cannot be played.');
  const formats: Array<{ itag?: number; url?: string; contentLength?: string }> = data.streamingData?.adaptiveFormats ?? [];
  const format = [140, 139].map(itag => formats.find(item => item.itag === itag && item.url && item.contentLength)).find(Boolean);
  const size = Number(format?.contentLength);
  if (!format?.url || !Number.isSafeInteger(size) || size <= 0) throw new Error('No playable audio stream was found.');
  const url = new URL(format.url);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.googlevideo.com')) throw new Error('Unexpected music stream host.');
  const stream = { url: format.url, size, expires: Date.now() + 4 * 60_000 };
  streams.set(videoId, stream);
  if (streams.size > 128) streams.delete(streams.keys().next().value!);
  return stream;
}

export const youtubeAudioAgent = agent;
