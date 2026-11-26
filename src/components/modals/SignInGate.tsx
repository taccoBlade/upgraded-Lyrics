'use client';
import { useState } from 'react';
import { accountsEnabled, googleLogin } from '@/lib/account/client';
import { EmailAccountForm } from './EmailAccountForm';
import styles from './Profile.module.css';

export function SignInGate() {
  const [emailOpen, setEmailOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function google() {
    setBusy(true);
    setMessage('');
    try { await googleLogin(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Google sign-in is unavailable.'); }
    finally { setBusy(false); }
  }
  return <main className={styles.gate}>
    <section aria-labelledby="gate-title" className={styles.entry}>
      <h1 id="gate-title">GATEKEEP.</h1>
      {accountsEnabled ? <>
        <button className={styles.google} disabled={busy} onClick={google}>Sign in with Google</button>
        <div className={styles.breaker} />
        {emailOpen ? <EmailAccountForm /> : <button className={styles.emailOption} onClick={() => setEmailOpen(true)}>Login/signup with email</button>}
      </> : <p role="status">Sign-in is unavailable on this installation.</p>}
      {message && <p role="alert">{message}</p>}
    </section>
  </main>;
}
