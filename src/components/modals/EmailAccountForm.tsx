'use client';
import { useState, type FormEvent } from 'react';
import { accountClient } from '@/lib/account/client';
import styles from './Profile.module.css';

export function EmailAccountForm() {
  const [email, setEmail] = useState('');
  const [step, setStep] = useState<'email' | 'password'>('email');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const callback = new URL('/account/callback', process.env.NEXT_PUBLIC_SITE_URL!).href;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setMessage('');
    if (step === 'email') {
      setEmail(email.trim());
      setStep('password');
      return;
    }
    const password = String(new FormData(event.currentTarget).get('password'));
    setBusy(true);
    try {
      const auth = accountClient().auth;
      const { error } = await auth.signInWithPassword({ email, password });
      if (!error) return;
      if (error.code !== 'invalid_credentials') throw error;
      if (password.length < 8) throw new Error('Check your password. New accounts need at least 8 characters.');
      const signup = await auth.signUp({ email, password, options: { emailRedirectTo: callback } });
      if (signup.error) throw signup.error;
      setMessage('New here? Check your email to confirm your account. Already registered? Check your password or reset it below.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Couldn’t reach the account service.');
    } finally { setBusy(false); }
  }
  async function reset() {
    setBusy(true);
    try {
      const { error } = await accountClient().auth.resetPasswordForEmail(email, {redirectTo: callback});
      if (error) throw error;
      setMessage('If you have an account, open the reset email in this browser.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Please try again.'); }
    finally { setBusy(false); }
  }
  return <form className={styles.email} onSubmit={submit}>
    {step === 'email' ? <label>Email<input autoFocus required autoComplete="email" type="email" value={email} onChange={e => setEmail(e.target.value)} /></label> :
      <><div className={styles.address}>{email}<button type="button" disabled={busy} onClick={() => {setStep('email'); setMessage('');}}>Change</button></div>
        <label>Password<input autoFocus key="password" name="password" required autoComplete="current-password" type="password" /></label>
        <p>Use your password, or choose one to create a new account.</p></>}
    <button className={styles.primary} disabled={busy}>{busy ? 'Please wait…' : 'Continue'}</button>
    {step === 'password' && <button type="button" disabled={busy} className={styles.forgot} onClick={reset}>Forgot password?</button>}
    {message && <p role="status">{message}</p>}
  </form>;
}
