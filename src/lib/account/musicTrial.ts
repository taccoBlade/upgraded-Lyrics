import type { User } from '@supabase/supabase-js';

export function hasMusicAccess(user?: User | null): boolean {
  return Boolean(user && !user.is_anonymous && user.role === 'authenticated' && user.email_confirmed_at
    && user.identities?.some(identity => identity.provider === 'google'
      && identity.identity_data?.email_verified === true
      && identity.identity_data.email?.toLowerCase() === user.email?.trim().toLowerCase()));
}
