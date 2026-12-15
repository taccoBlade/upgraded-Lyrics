import { requireOwner } from '@/lib/account/requireOwner';
import { getOptionalSupabaseAdmin } from '@/lib/vault/supabaseAdmin';
import { isTheme, overrides, parseRemix } from '@/lib/remix';

const unavailable = () => Response.json({ error: 'Remix storage unavailable' }, { status: 503 });

export async function GET() {
  const db = getOptionalSupabaseAdmin();
  if (!db) return unavailable();
  const { data, error } = await db.from('gk_theme_remixes').select('theme, config');
  if (error) return unavailable();
  const themes: Record<string, unknown> = {};
  for (const row of data) {
    const config = parseRemix(row.config);
    if (isTheme(row.theme) && config) themes[row.theme] = overrides(config);
  }
  return Response.json(themes, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=10' } });
}

export async function POST(request: Request) {
  const denied = await requireOwner(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  const config = parseRemix(body?.config);
  if (!isTheme(body?.theme) || !config) return Response.json({ error: 'Invalid remix' }, { status: 400 });
  const db = getOptionalSupabaseAdmin();
  if (!db) return unavailable();
  const { error } = await db.from('gk_theme_remixes').upsert({ theme: body.theme, config: overrides(config) });
  return error ? unavailable() : Response.json({ ok: true });
}
