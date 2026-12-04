import { requireVaultOwner } from '@/lib/vault/ownerAuth';
import { runVaultIncrementalSync } from '@/lib/vault/incrementalSync';

export const dynamic = 'force-dynamic';

async function handleSync(request: Request) {
  const denied = await requireVaultOwner(request);
  if (denied) return denied;

  try {
    const report = await runVaultIncrementalSync();
    return Response.json(report, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Incremental sync failed.';
    return Response.json({ error: message }, { status: 500 });
  }
}

export const GET = handleSync;
export const POST = handleSync;
