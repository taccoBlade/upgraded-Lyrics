'use client';

import { useIdentity } from '@/lib/account/session';

export type AccountFeature = 'hiddenWorlds' | 'cinematicThemeGallery';

const FEATURE_EMAIL_ALLOWLIST: Record<AccountFeature, ReadonlySet<string>> = {
  hiddenWorlds: new Set(['saumyaparekh937@gmail.com']),
  cinematicThemeGallery: new Set(['saumyaparekh937@gmail.com']),
};

/**
 * Checks whether a normalized account email holds access to a gated preview feature.
 */
export function hasAccountFeatureAccess(
  email: string | null | undefined,
  feature: AccountFeature
): boolean {
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return FEATURE_EMAIL_ALLOWLIST[feature].has(normalized);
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
