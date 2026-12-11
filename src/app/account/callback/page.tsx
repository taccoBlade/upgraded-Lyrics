'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { accountClient } from '@/lib/account/client';

let exchange: Promise<boolean> | undefined;
let androidHandoff: string | undefined;

function getAndroidHandoff(params: URLSearchParams) {
  if (androidHandoff) return androidHandoff;
  const state = document.cookie.match(/(?:^|;\s*)gatekeep-android-state=([a-f0-9]{32})(?:;|$)/)?.[1];
  if (!state) return undefined;
  document.cookie = 'gatekeep-android-state=; Max-Age=0; Path=/account/callback; SameSite=Lax';
  const code = params.get('code') ?? '';
  const query = new URLSearchParams({ state });
  if (!params.has('error') && /^[\w.-]{16,512}$/.test(code)) query.set('code', code);
  else query.set('error', 'canceled');
  history.replaceState(null, '', '/account/callback');
  androidHandoff = `intent://auth/complete?${query}#Intent;scheme=gatekeepapp;package=space.saumya.gatekeep;end`;
  return androidHandoff;
}

export default function AccountCallback() {
  const [message, setMessage] = useState('Finishing sign-in…');
  const [androidReturn, setAndroidReturn] = useState<string>();
  const [recovering, setRecovering] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(location.search);
    const handoff = getAndroidHandoff(params);
    if (handoff) {
      setAndroidReturn(handoff);
      setMessage('Return to the Gatekeep app to finish sign-in.');
      return;
    }
    if (!exchange) {
      const code = params.get('code');
      history.replaceState(null, '', '/account/callback');
      exchange = (async () => {
        if (!code || params.has('error')) throw new Error('Sign-in was canceled or expired.');
        const auth = accountClient().auth;
        let recovery = false;
        const { data: listener } = auth.onAuthStateChange(event => {
          if (event === 'PASSWORD_RECOVERY') recovery = true;
        });
        try {
          const { error } = await auth.exchangeCodeForSession(code);
          if (error) throw new Error('This sign-in link has expired. Start again from GATEKEEP.');
        } finally { listener.subscription.unsubscribe(); }
        if ((await auth.getUser()).error) throw new Error('The account could not be verified.');
        return recovery;
      })();
    }
    exchange
      .then((recovery) => {
        if (!active) return;
        if (recovery) {
          setRecovering(true);
          setMessage('Choose a new password.');
          return;
        }
        if (
          window.name === 'gatekeep-identity' ||
          sessionStorage.getItem('gatekeep.oauth-popup') === '1'
        ) {
          sessionStorage.removeItem('gatekeep.oauth-popup');
          setMessage('Signed in. Return to your player.');
          window.close();
        } else window.location.replace('/');
      })
      .catch((e) => {
        if (active) setMessage(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <main className="min-h-screen bg-[#080808] text-neutral-100 grid place-content-center gap-5 p-6">
      <h1 className="text-2xl">GATEKEEP.</h1>
      <p role="status">{message}</p>
      {androidReturn && <a href={androidReturn} className="underline">Return to Gatekeep</a>}
      {recovering && <form className="grid gap-3" onSubmit={async event => {
        event.preventDefault();
        if (saving) return;
        const password = String(new FormData(event.currentTarget).get('password'));
        setSaving(true);
        try {
          const { error } = await accountClient().auth.updateUser({ password });
          if (error) throw error;
          setRecovering(false);
          setMessage('Password updated.');
        } catch (error) {
          setMessage(error instanceof Error ? error.message : 'Please try again.');
        } finally { setSaving(false); }
      }}>
        <label>New password<input className="block w-full bg-neutral-900 p-3" name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
        <button disabled={saving} className="bg-white text-black p-2">Save password</button>
      </form>}
      {!androidReturn && <Link href="/?account=open" className="underline">
        Return to player
      </Link>}
    </main>
  );
}
