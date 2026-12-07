import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const CIRCUIT_KEY = '__monochrome_circuit__';
const FAILURE_THRESHOLD = 10;
const COOLDOWN_MS = 90_000; // 90s soft cooldown so transient rate-limits never lock out Monochrome for days

interface CircuitState {
  consecutiveFailures: number;
  trippedUntilMs: number;
  lastCheckedMs: number;
}

let memoryState: CircuitState = {
  consecutiveFailures: 0,
  trippedUntilMs: 0,
  lastCheckedMs: 0,
};

function getOptionalAdmin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function shouldUseVaultCatalog(): Promise<boolean> {
  if (process.env.VAULT_FORCE_PRIMARY === 'true') return true;
  const now = Date.now();
  if (memoryState.trippedUntilMs > now) return true;

  // Hydrate from Supabase if cold-started within the last 60s
  if (now - memoryState.lastCheckedMs > 60_000) {
    memoryState.lastCheckedMs = now;
    try {
      const db = getOptionalAdmin();
      if (db) {
        const { data } = await db
          .from('vault_sync_state')
          .select('changes_page_token, last_sync_at')
          .eq('root_folder_id', CIRCUIT_KEY)
          .maybeSingle();
        if (data?.changes_page_token) {
          const parsed = JSON.parse(data.changes_page_token) as Partial<CircuitState>;
          memoryState.consecutiveFailures = Number(parsed.consecutiveFailures ?? 0);
          memoryState.trippedUntilMs = Number(parsed.trippedUntilMs ?? 0);
        }
      }
    } catch {
      // Non-fatal: keep in-memory state
    }
  }

  return memoryState.trippedUntilMs > now;
}

async function persistCircuitState(state: CircuitState): Promise<void> {
  try {
    const db = getOptionalAdmin();
    if (!db) return;
    await db.from('vault_sync_state').upsert({
      root_folder_id: CIRCUIT_KEY,
      changes_page_token: JSON.stringify(state),
      last_sync_at: new Date().toISOString(),
      last_sync_status: state.trippedUntilMs > Date.now() ? 'vault_fallback_2d' : 'monochrome_active',
      updated_at: new Date().toISOString(),
    });
  } catch {
    // Non-fatal
  }
}

export async function recordMonochromeSuccess(): Promise<void> {
  if (memoryState.consecutiveFailures === 0 && memoryState.trippedUntilMs === 0) return;
  memoryState = { consecutiveFailures: 0, trippedUntilMs: 0, lastCheckedMs: Date.now() };
  await persistCircuitState(memoryState);
}

export async function recordMonochromeFailure(): Promise<{
  tripped: boolean;
  consecutiveFailures: number;
}> {
  const now = Date.now();
  const nextFailures = memoryState.consecutiveFailures + 1;
  const wasCooldownExpired = memoryState.trippedUntilMs > 0 && now >= memoryState.trippedUntilMs;
  const tripped = wasCooldownExpired || nextFailures >= FAILURE_THRESHOLD;

  memoryState = {
    consecutiveFailures: nextFailures,
    trippedUntilMs: tripped ? now + COOLDOWN_MS : 0,
    lastCheckedMs: now,
  };

  if (tripped || nextFailures % 5 === 0) {
    await persistCircuitState(memoryState);
  }
  return { tripped, consecutiveFailures: nextFailures };
}

export function resetCatalogCircuitForTests(): void {
  memoryState = { consecutiveFailures: 0, trippedUntilMs: 0, lastCheckedMs: 0 };
}
