'use client';
import { useEffect, useState } from 'react';
import { accountClient } from '@/lib/account/client';

let exchange: Promise<void> | undefined;
export default function AccountCallback() {
  const [message, setMessage] = useState('Finishing sign-in…');
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(location.search);
    if (!exchange) {
      const code = params.get('code');
      history.replaceState(null, '', '/account/callback');
      exchange = (async () => {
        if (!code || params.has('error')) throw new Error('Sign-in was canceled or expired.');
        const auth = accountClient().auth;
        const { error } = await auth.exchangeCodeForSession(code);
        if (error) throw new Error('This sign-in link has expired. Start again from GATEKEEP.');
        if ((await auth.getUser()).error) throw new Error('The account could not be verified.');
      })();
    }
    exchange
      .then(() => {
        if (!active) return;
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
      <a href="/" className="underline">
        Return to player
      </a>
    </main>
  );
}
