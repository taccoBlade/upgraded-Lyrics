'use client';
import { useState, type FormEvent } from 'react';
import { accountClient } from '@/lib/account/client';
import styles from './Profile.module.css';

type Mode = 'signin' | 'signup' | 'reset';

export function EmailAccountForm({ ready }: { ready: boolean }) {
  const [mode, setMode] = useState<Mode>('signin');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const creating = mode === 'signup';
  const resetting = mode === 'reset';
  function switchMode(next: Mode) {
    setMode(next);
    setMessage('');
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get('email')).trim();
    const password = String(fields.get('password') ?? '');
    const callback = new URL('/account/callback', process.env.NEXT_PUBLIC_SITE_URL).href;
    setBusy(true);
    setMessage('');
    try {
      const auth = accountClient().auth;
      if (resetting) {
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo: callback });
        if (error) throw error;
        setMessage('If you have an account, open the reset email in this browser.');
      } else if (creating) {
        const { error } = await auth.signUp({ email, password, options: { emailRedirectTo: callback } });
        if (error) throw error;
        setMessage('Check your inbox and open the confirmation link in this browser to finish.');
      } else {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Couldn’t reach the account service. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return <div className={styles.email}>
    <div className={styles.modes}>
      <button type="button" disabled={busy} aria-pressed={!creating} onClick={() => switchMode('signin')}>Sign in</button>
      <button type="button" disabled={busy} aria-pressed={creating} onClick={() => switchMode('signup')}>Create account</button>
    </div>
    <form onSubmit={submit}>
      {creating && <p>Preview registration is invite-only. Use your invited email.</p>}
      {resetting && <p>Enter your account email to reset your password.</p>}
      <label>Email<input name="email" type="email" autoComplete="email" required /></label>
      {!resetting && <label>Password<input key={mode} name="password" type="password" minLength={creating ? 8 : undefined}
        autoComplete={creating ? 'new-password' : 'current-password'} required /></label>}
      {!creating && !resetting && <button type="button" className={styles.forgot} disabled={busy} onClick={() => switchMode('reset')}>Forgot password?</button>}
      <button className={styles.primary} disabled={!ready || busy}>{busy ? 'Please wait…' : creating ? 'Create account' : resetting ? 'Send reset link' : 'Sign in with email'}</button>
    </form>
    {message && <p role="status">{message}</p>}
  </div>;
}
