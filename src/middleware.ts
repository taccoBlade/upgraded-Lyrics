import { NextRequest, NextResponse } from 'next/server';

// A bounded per-worker burst limit. The host must overwrite its trusted client-IP
// header. Self-hosted workers without that guarantee share one bucket per group.
const buckets = new Map<string, number>();
let windowEnd = 0;
export function middleware(req: NextRequest) {
  const now = Date.now();
  if (now >= windowEnd) {
    buckets.clear();
    windowEnd = now + 60000;
  }
  const path = req.nextUrl.pathname;
  const group = path.startsWith('/api/auth/')
    ? 'auth'
    : path.startsWith('/api/account/')
      ? 'account'
      : 'catalog';
  const ip =
    process.env.VERCEL === '1'
      ? req.headers.get('x-vercel-forwarded-for')?.split(',')[0]
      : undefined;
  const key = group + '/' + (ip || 'shared');
  const count = buckets.get(key) ?? 0;
  if (
    (!count && buckets.size >= 8192) ||
    count >= (group === 'catalog' ? 120 : 30)
  ) {
    return new NextResponse(null, {
      status: 429,
      headers: {
        'Retry-After': String(Math.ceil((windowEnd - now) / 1000)),
        'Cache-Control': 'no-store',
      },
    });
  }
  buckets.set(key, count + 1);
  return NextResponse.next();
}
export const config = {
  matcher: [
    '/api/auth/signin/:path*',
    '/api/auth/callback/:path*',
    '/api/account/:path*',
    '/api/catalog/:path*',
    '/api/lyrics',
    '/api/unreleased',
  ],
};
