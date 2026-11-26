import { requireAccount } from '@/lib/account/requireAccount';
// Only public search metadata crosses this boundary. Playback uses the catalog's direct URLs.
export async function GET(request: Request) {
  const denied = await requireAccount(request);
  if (denied) return denied;
  const query = new URL(request.url).searchParams.get('q')?.trim();
  if (!query || query.length > 256) {
    return Response.json({ error: 'Enter a search term of up to 256 characters.' }, { status: 400 });
  }

  const url = new URL('https://tracks.monochrome.st/search');
  url.searchParams.set('q', query);
  try {
    const upstream = await fetch(url, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
    });
    if (upstream.status === 429) {
      return Response.json({ error: 'Catalog busy. Please retry.' }, { status: 429 });
    }
    if (!upstream.ok) throw new Error('Search unavailable');
    const { tracks, releases } = await upstream.json();
    if (!Array.isArray(tracks)) throw new Error('Invalid search response');
    return Response.json({ tracks, releases: Array.isArray(releases) ? releases : [] });
  } catch {
    return Response.json({ error: 'Catalog unavailable.' }, { status: 502 });
  }
}
