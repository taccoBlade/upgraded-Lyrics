'use client';

import { useEffect, useState } from 'react';
import { accountClient } from '@/lib/account/client';
import { OWNER_EMAIL } from '@/lib/account/ownerAuth';

export default function PairSomera() {
  const [challenge, setChallenge] = useState('');
  const [owner, setOwner] = useState(false);
  const [message, setMessage] = useState('Checking your Gatekeep account…');
  const [callback, setCallback] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const value = location.hash.slice(1);
    if (!/^[a-zA-Z0-9_-]{43}$/.test(value)) { setMessage('Start pairing from the Somera app.'); return; }
    setChallenge(value);
    try {
      const { data } = accountClient().auth.onAuthStateChange((_event, session) => {
        setCallback('');
        const ok = session?.user.email?.toLowerCase() === OWNER_EMAIL;
        setOwner(ok);
        setMessage(ok ? 'Match the six characters on your phone before pairing.' : 'Sign in with the primary Gatekeep account, then return to this tab.');
      });
      return () => data.subscription.unsubscribe();
    } catch { setMessage('Account verification is unavailable.'); }
  }, []);
  async function pair() {
    setBusy(true);
    try {
      const { data } = await accountClient().auth.getSession();
      if (!data.session) throw new Error();
      const res = await fetch('/api/owner/somera', {
        method: 'POST', cache: 'no-store', redirect: 'error',
        headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'pair', challenge }),
      });
      if (!res.ok) throw new Error();
      const { grant } = await res.json();
      setCallback('somera-owner://paired/return#' + grant);
      setMessage('Open Somera on this phone to finish pairing.');
    } catch { setMessage('Pairing failed. Check the account and try again.'); }
    finally { setBusy(false); }
  }
  return <main className="min-h-dvh grid place-items-center bg-[#eee6d2] p-5 text-[#262b27]">
    <section className="max-w-sm rounded-sm border-2 border-[#373c32] p-7 shadow-[5px_6px_0_#84927e]">
      <h1 className="text-4xl font-serif italic">Pair Somera</h1>
      {challenge && <p className="my-5 font-mono text-3xl tracking-widest">{challenge.slice(0, 6)}</p>}
      <p role="status" className="my-4">{message}</p>
      {owner && !callback && <button disabled={busy} className="rounded bg-[#243c33] px-4 py-3 text-white" onClick={pair}>Pair for four hours</button>}
      {callback && <a className="underline" href={callback}>Open Somera</a>}
      {!owner && challenge && <a className="underline" href="/" target="_blank" rel="noopener noreferrer">Open Gatekeep sign-in</a>}
    </section>
  </main>;
}
