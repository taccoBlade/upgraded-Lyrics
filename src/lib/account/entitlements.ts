'use client';

import { useIdentity } from '@/lib/account/session';

export type AccountFeature =
  | 'hiddenWorlds'
  | 'cinematicThemeGallery'
  | 'theMoment'
  | 'nexusDiagnostics'
  | 'vaultLibrary'
  | 'djFlowConsole';

const OWNER_ALLOWLIST = new Set(['saumyaparekh937@gmail.com']);

const FEATURE_EMAIL_ALLOWLIST: Partial<Record<AccountFeature, ReadonlySet<string>>> = {
  theMoment: OWNER_ALLOWLIST,
  nexusDiagnostics: OWNER_ALLOWLIST,
  djFlowConsole: OWNER_ALLOWLIST,
};

/**
 * Checks whether a normalized account email holds access to a gated feature.
 * Features without an allowlist are open to all users.
 */
export function hasAccountFeatureAccess(
  email: string | null | undefined,
  feature: AccountFeature
): boolean {
  const allowlist = FEATURE_EMAIL_ALLOWLIST[feature];
  if (feature === 'vaultLibrary') return typeof email === 'string' && email.trim().length > 0;
  if (!allowlist) return true;
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return allowlist.has(normalized);
}

/**
 * Non-reactive entitlement lookup for FrameBus / rAF loops.
 */
export function isFeatureEntitledForCurrentIdentity(feature: AccountFeature): boolean {
  return hasAccountFeatureAccess(useIdentity.getState().user?.email, feature);
}

/**
 * Reactive React hook subscribing only to the signed-in account email.
 */
export function useAccountFeatureAccess(feature: AccountFeature): boolean {
  const email = useIdentity((s) => s.user?.email);
  return hasAccountFeatureAccess(email, feature);
}
