import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { requireOwner } from '@/lib/account/requireOwner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

// The native bridge independently verifies this exact response over HTTPS.
export async function GET(request: Request) {
  const denied = await requireOwner(request, true);
  return denied ?? new Response(null, { status: 204, headers: { ...headers, 'X-Gatekeep-Creative': 'v1' } });
}

// Keep the encoder out of the public JS bundle and the offline asset cache.
export async function POST(request: Request) {
  const denied = await requireOwner(request, true);
  if (denied) return denied;
  const asset = new URL(request.url).searchParams.get('asset');
  const file = asset === 'themes' ? 'reading-room.mjs' : 'cinema.mjs';
  const renderer = await readFile(path.join(process.cwd(), 'src/owner', file), 'utf8');
  return new Response(renderer, { headers: { ...headers, 'Content-Type': 'text/javascript; charset=utf-8' } });
}
