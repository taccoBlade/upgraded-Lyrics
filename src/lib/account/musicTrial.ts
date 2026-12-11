import type { User } from '@supabase/supabase-js';
import { OWNER_EMAIL } from './ownerAuth';

export function hasMusicTrial(user?: User | null): boolean {
  return Boolean(user && !user.is_anonymous && user.role === 'authenticated' && user.email_confirmed_at
    && user.email?.trim().toLowerCase() === OWNER_EMAIL
    && user.identities?.some(identity => identity.provider === 'google'
      && identity.identity_data?.email_verified === true
      && identity.identity_data.email?.toLowerCase() === OWNER_EMAIL));
}
