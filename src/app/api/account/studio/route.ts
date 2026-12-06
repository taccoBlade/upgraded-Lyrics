import { requireOwner } from '@/lib/account/requireOwner';
import { getOptionalSupabaseAdmin } from '@/lib/vault/supabaseAdmin';
import {
  DEFAULT_OWNER_STUDIO_CONFIG,
  sanitizeOwnerStudioConfig,
  type OwnerStudioConfig,
} from '@/lib/account/studioSettings';

export const dynamic = 'force-dynamic';

const STUDIO_COLLECTION = 'preferences';
const STUDIO_RECORD_ID = 'studio-owner-config';
let localDevStudioCache: OwnerStudioConfig = { ...DEFAULT_OWNER_STUDIO_CONFIG };

async function resolveOwnerUserId(request: Request): Promise<string | null> {
  const supabase = getOptionalSupabaseAdmin();
  if (!supabase) return null;
  const token = request.headers.get('authorization')?.match(/^Bearer ([\w.-]{20,8192})$/)?.[1];
  if (!token) return null;
  const { data } = await supabase.auth.getUser(token);
  return data?.user?.id ?? null;
}

export async function GET(request: Request) {
  const denied = await requireOwner(request);
  if (denied) return denied;

  const supabase = getOptionalSupabaseAdmin();
  const ownerId = await resolveOwnerUserId(request);
  if (supabase && ownerId) {
    try {
      const { data } = await supabase
        .from('gk_library_records')
        .select('data')
        .eq('owner_id', ownerId)
        .eq('collection', STUDIO_COLLECTION)
        .eq('id', STUDIO_RECORD_ID)
        .maybeSingle();

      const config = sanitizeOwnerStudioConfig(data?.data, DEFAULT_OWNER_STUDIO_CONFIG);
      return Response.json({ ownerOnly: true, config }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch {
      // Fallback safely if database row not created yet
    }
  }

  return Response.json(
    { ownerOnly: true, config: localDevStudioCache },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}

export async function PUT(request: Request) {
  const denied = await requireOwner(request);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid Studio settings payload.' }, { status: 400 });
  }

  const sanitized = sanitizeOwnerStudioConfig(body, localDevStudioCache);
  localDevStudioCache = sanitized;

  const supabase = getOptionalSupabaseAdmin();
  const ownerId = await resolveOwnerUserId(request);
  if (supabase && ownerId) {
    try {
      await supabase.from('gk_library_records').upsert(
        {
          owner_id: ownerId,
          collection: STUDIO_COLLECTION,
          id: STUDIO_RECORD_ID,
          data: sanitized,
        },
        { onConflict: 'owner_id,collection,id' }
      );
    } catch {
      return Response.json({ error: 'Failed to persist Studio configuration.' }, { status: 500 });
    }
  }

  return Response.json(
    { ownerOnly: true, config: sanitized },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
