import { getNexusRuntime, redactSecretValues } from '@/engine/nexus';
import { requireOwner } from '@/lib/account/requireOwner';

/**
 * Owner-only (`saumyaparekh937@gmail.com`) server telemetry & provider governance endpoint.
 * Never exposes API credentials, tokens, keys, or personal account secrets.
 */
export async function GET(request: Request) {
  const denied = await requireOwner(request);
  if (denied) return denied;

  const runtime = getNexusRuntime();
  const snapshot = runtime.getDiagnosticsSnapshot();
  const providers = runtime.registry.listAllDescriptors().map((desc) => ({
    id: desc.id,
    name: desc.name,
    roles: desc.roles,
    approvalStatus: desc.approvalStatus,
    upstreamDependency: desc.upstreamDependency,
    enabledByDefault: desc.enabledByDefault,
    permitsFullStreaming: desc.capabilities.permitsFullStreaming,
    permitsWebAudioPCM: desc.capabilities.permitsWebAudioPCM,
    requiresVisibleMediaElement: desc.capabilities.requiresVisibleMediaElement,
  }));

  const envReadiness = {
    jamendoConfigured: Boolean(
      process.env.NEXT_PUBLIC_JAMENDO_CLIENT_ID &&
        process.env.NEXT_PUBLIC_JAMENDO_CLIENT_ID !== 'demo_client_id'
    ),
    spotifyConfigured: Boolean(process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID),
    youtubeConfigured: Boolean(process.env.YOUTUBE_API_KEY),
    accountsEnabled: process.env.NEXT_PUBLIC_ACCOUNTS_ENABLED === 'true',
  };

  return Response.json(
    redactSecretValues({
      ownerOnly: true,
      providers,
      envReadiness,
      diagnostics: snapshot,
    }),
    { status: 200, headers: { 'Cache-Control': 'private, no-store' } }
  );
}
