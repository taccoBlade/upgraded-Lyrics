import { requireAccount } from '@/lib/account/requireAccount';
import { getNexusRuntime } from '@/engine/nexus';

// Legacy Monochrome search metadata route governed by NEXUS health/circuit controls.
export async function GET(request: Request) {
  const denied = await requireAccount(request);
  if (denied) return denied;
  const query = new URL(request.url).searchParams.get('q')?.trim();
  if (!query || query.length > 256) {
    return Response.json({ error: 'Enter a search term of up to 256 characters.' }, { status: 400 });
  }

  const runtime = getNexusRuntime();
  if (!runtime.healthMonitor.canAttempt('monochrome')) {
    return Response.json(
      {
        error: 'Upstream Monochrome catalog temporarily unavailable.',
        providerStatus: 'UNAVAILABLE',
        tracks: [],
        releases: [],
      },
      { status: 503 }
    );
  }

  const url = new URL('https://tracks.monochrome.st/search');
  url.searchParams.set('q', query);
  try {
    const upstream = await fetch(url, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(4500)]),
    });
    if (upstream.status === 429) {
      runtime.healthMonitor.recordFailure('monochrome', { category: 'rate_limited', retryAfterMs: 60_000 });
      return Response.json({ error: 'Catalog busy. Please retry.' }, { status: 429 });
    }
    if (!upstream.ok) {
      runtime.healthMonitor.recordFailure('monochrome', { category: 'upstream_down', message: `HTTP ${upstream.status}` });
      throw new Error('Search unavailable');
    }
    const { tracks, releases } = await upstream.json();
    if (!Array.isArray(tracks)) throw new Error('Invalid search response');
    runtime.healthMonitor.recordSuccess('monochrome');
    return Response.json({ tracks, releases: Array.isArray(releases) ? releases : [] });
  } catch {
    runtime.healthMonitor.recordFailure('monochrome', { category: 'transient_timeout', message: 'Upstream search failed' });
    return Response.json({ error: 'Catalog unavailable.', providerStatus: 'UNAVAILABLE' }, { status: 502 });
  }
}
