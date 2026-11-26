'use client';
import { useEffect, useRef, useState } from 'react';
import { UserRound, X } from 'lucide-react';
import { accountClient, accountsEnabled, googleLogin, googleProviderEnabled } from '@/lib/account/client';
import {
  listenForAccount,
  useIdentity,
  resolveSync,
  retrySync,
  resumeLibrarySession,
} from '@/lib/account/session';
import { mergeGuestLibrary, exportAccountData } from '@/lib/account/librarySync';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { saveTheme } from '@/lib/account/themes';
import { getThemeMeta } from '@/components/visualizer/themes/ThemeRegistry';
import { usePlayerStore, THEME_MODES } from '@/stores/usePlayerStore';
import styles from './Profile.module.css';

export function ProfileButton() {
  const user = useIdentity((s) => s.user);
  const name =
    typeof user?.user_metadata.full_name === 'string' ? user.user_metadata.full_name.trim() : '';
  const source = user?.user_metadata.avatar_url;
  const photo =
    typeof source === 'string' &&
    /^https:\/\/lh[0-9]+\.googleusercontent\.com\/[a-zA-Z0-9_=/.-]+$/.test(source)
      ? source
      : '';
  const [failed, setFailed] = useState('');
  return (
    <button
      className={styles.trigger}
      aria-label="Your account"
      title={name || 'Your account'}
      aria-haspopup="dialog"
      onClick={() => window.dispatchEvent(new Event('gatekeep:account'))}
    >
      {photo && photo !== failed ? (
        <img
          src={photo}
          width={28}
          height={28}
          className="rounded-full object-cover"
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(photo)}
        />
      ) : name ? (
        name.slice(0, 1).toUpperCase()
      ) : (
        <><UserRound size={15} /><span>Account</span></>
      )}
    </button>
  );
}

export function LoginGateModal() {
  const { user, status, ready } = useIdentity();
  const [open, setOpen] = useState(false),
    [view, setView] = useState<'profile' | 'settings' | 'merge' | 'delete'>('profile');
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState('');
  const [scope, setScope] = useState<'global' | 'song' | 'playlist'>('global');
  const dialog = useRef<HTMLDialogElement>(null);
  const [provider, setProvider] = useState<'checking' | 'available' | 'closed' | 'error'>('checking');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open || user || !accountsEnabled) return;
    const controller = new AbortController();
    setProvider('checking');
    googleProviderEnabled(AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]))
      .then(enabled => { if (!controller.signal.aborted) setProvider(enabled ? 'available' : 'closed'); })
      .catch(() => { if (!controller.signal.aborted) setProvider('error'); });
    return () => controller.abort();
  }, [open, user, attempt]);
  useEffect(listenForAccount, []);
  useEffect(() => {
    const show = () => {
      setView('profile');
      setOpen(true);
      setMessage('');
    };
    window.addEventListener('gatekeep:account', show);
    if (new URL(window.location.href).searchParams.get('account') === 'open') show();
    return () => window.removeEventListener('gatekeep:account', show);
  }, []);
  useEffect(() => {
    if (!open) return;
    const el = dialog.current!,
      trigger = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open]);
  useEffect(() => {
    setView('profile');
    setMessage('');
    setConfirm('');
  }, [user?.id]);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Please retry.');
    } finally {
      setBusy(false);
    }
  }
  function library() {
    setOpen(false);
    useLibraryStore.setState({ activePlaylist: null });
    usePlayerStore.getState().setIsSearchDrawerOpen(true);
    window.dispatchEvent(new Event('gatekeep:open-library'));
  }
  async function signOut(everywhere: boolean) {
    const { error } = await accountClient().auth.signOut({ scope: everywhere ? 'global' : 'local' });
    if (error) throw new Error('Sign-out failed. Reconnect and try again.');
  }
  async function download() {
    const payload = await exportAccountData();
    const link = document.createElement('a'),
      url = URL.createObjectURL(
        new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      );
    link.href = url;
    link.download = 'gatekeep-personal-library.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function remove() {
    const { data } = await accountClient().auth.getSession();
    const response = await fetch('/api/account/delete', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        Authorization: 'Bearer ' + data.session?.access_token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ confirmation: confirm }),
    });
    if (!response.ok)
      throw new Error(
        response.status === 401
          ? 'Sign in with Google again, then confirm within five minutes.'
          : 'Deletion unavailable. Your request can be retried.',
      );
    await accountClient().auth.signOut({ scope: 'local' });
    setOpen(false);
  }
  const leaveWarning = status !== 'Synced' && user;
  return (
    open && (
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="profile-title"
        onCancel={() => setOpen(false)}
        onKeyDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            const r = e.currentTarget.getBoundingClientRect();
            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
              setOpen(false);
          }
        }}
      >
        <div className={styles.mast}>
          <span>GATEKEEP.</span>
          <button aria-label="Close account" onClick={() => setOpen(false)}>
            <X size={18} />
          </button>
        </div>
        <h1 id="profile-title">
          {!user
            ? 'Your library'
            : view === 'settings'
              ? 'Account settings'
              : view === 'merge'
                ? 'Merge guest library?'
                : view === 'delete'
                  ? 'Delete account?'
                  : String(user.user_metadata.full_name || 'Your account')}
        </h1>
        {!user ? (
          <>
            <p role="status">
              {accountsEnabled
                ? provider === 'available' ? 'Sign in to keep your playlists, likes and listening history across devices.'
                  : provider === 'closed' ? 'Google sign-in hasn’t been connected yet. You can keep listening as a guest.'
                  : provider === 'error' ? 'Couldn’t reach the sign-in service.'
                  : 'Checking Google sign-in…'
                : 'Your playlists and likes are saved in this browser. Cloud sign-in is currently closed.'}
            </p>
            {accountsEnabled && (
              <button
                className={styles.primary}
                disabled={!ready || busy || provider !== 'available'}
                onClick={() => run(googleLogin)}
              >
                Continue with Google
              </button>
            )}
            {accountsEnabled && provider === 'error' && <button className={styles.row} onClick={() => setAttempt(n => n + 1)}>Retry connection</button>}
            <button className={accountsEnabled ? styles.row : styles.primary} onClick={library}>
              Continue as guest
            </button>
          </>
        ) : (
          <>
            <p role="status">{status}</p>
            {view === 'profile' && (
              <>
                <button className={styles.primary} onClick={library}>
                  Your Library
                </button>
                <button className={styles.row} onClick={library}>
                  Playlists
                </button>
                <button className={styles.row} onClick={() => run(resumeLibrarySession)}>
                  Resume saved playback
                </button>
                <button className={styles.row} onClick={() => setView('settings')}>
                  Settings
                </button>
              </>
            )}
            {view === 'settings' && (
              <>
                <fieldset className="grid gap-2 pb-3">
                  <legend className="text-sm mb-2">Visualizer preference</legend>
                  <select
                    aria-label="Preference scope"
                    className="bg-neutral-900 p-2"
                    value={scope}
                    onChange={(e) => setScope(e.target.value as typeof scope)}
                  >
                    <option value="global">Library default</option>
                    <option value="song">Current song</option>
                    <option value="playlist">Playing playlist</option>
                  </select>
                  <select
                    aria-label="Choose visualizer"
                    className="bg-neutral-900 p-2"
                    value=""
                    onChange={(e) => {
                      const choice = e.target.value;
                      void run(async () => {
                        await saveTheme(scope, choice === 'inherit' ? '' : choice);
                        setMessage('Visualizer preference saved.');
                      });
                    }}
                  >
                    <option value="" disabled>
                      Choose visualizer
                    </option>
                    {scope !== 'global' && <option value="inherit">Inherit default</option>}
                    {THEME_MODES.map((m) => (
                      <option key={m} value={m}>
                        {getThemeMeta(m)?.name || m}
                      </option>
                    ))}
                  </select>
                </fieldset>
                <button className={styles.row} onClick={() => setView('merge')}>
                  Merge this browser’s guest library
                </button>
                <button className={styles.row} disabled={busy} onClick={() => run(download)}>
                  Export data
                </button>
                <button className={styles.row} onClick={retrySync}>
                  Sync now
                </button>
                <button className={styles.row} onClick={() => setView('delete')}>
                  Delete account
                </button>
                {leaveWarning && (
                  <p>
                    Signing out clears this account’s device copy. Sync or export pending changes first.
                  </p>
                )}
                <button
                  className={styles.row}
                  disabled={busy}
                  onClick={() => run(() => signOut(false))}
                >
                  Sign out
                </button>
                <button className={styles.row} disabled={busy} onClick={() => run(() => signOut(true))}>
                  Sign out everywhere
                </button>
              </>
            )}
            {view === 'merge' && (
              <>
                <p>
                  Copy this device’s guest playlists, likes and history into your private account.
                  Existing account entries take precedence.
                </p>
                <button
                  className={styles.primary}
                  disabled={busy || status !== 'Synced'}
                  onClick={() =>
                    run(async () => {
                      const count = await mergeGuestLibrary();
                      setView('settings');
                      setMessage(count + ' library records added.');
                      retrySync();
                    })
                  }
                >
                  Confirm merge
                </button>
              </>
            )}
            {view === 'delete' && (
              <>
                <p>
                  This permanently removes your account and its private library. Verify with Google,
                  then type DELETE to confirm.
                </p>
                <button className={styles.row} disabled={busy} onClick={() => run(googleLogin)}>
                  Verify with Google
                </button>
                <input
                  aria-label="Type DELETE to confirm"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="off"
                />
                <button
                  className={styles.primary}
                  disabled={busy || confirm !== 'DELETE'}
                  onClick={() => run(remove)}
                >
                  Permanently delete account
                </button>
              </>
            )}
            {status === 'Conflicting edits' && (
              <>
                <p>
                  This device and another device changed the library. Export a copy before choosing the
                  version to keep.
                </p>
                <button className={styles.row} onClick={() => run(download)}>
                  Export device copy
                </button>
                <button className={styles.row} onClick={() => resolveSync('cloud')}>
                  Use cloud version
                </button>
                <button className={styles.row} onClick={() => resolveSync('device')}>
                  Keep device version
                </button>
              </>
            )}
            {view !== 'profile' && (
              <button className={styles.row} onClick={() => setView('profile')}>
                Back to account
              </button>
            )}
          </>
        )}
        {message && <p role="status">{message}</p>}
        <a className={styles.privacy} href="/privacy" target="_blank" rel="noreferrer">
          Privacy
        </a>
      </dialog>
    )
  );
}
