'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, UserRound, X } from 'lucide-react';
import { accountClient, googleLogin } from '@/lib/account/client';
import {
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
import { useAccountFeatureAccess } from '@/lib/account/entitlements';
import { OwnerNexusDiagnosticsPanel } from './OwnerNexusDiagnosticsPanel';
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
      className={`${styles.trigger} ${!photo && !name ? '!w-auto !px-3' : ''}`}
      aria-label="Your account"
      title={name || 'Your account'}
      aria-haspopup="dialog"
      onClick={() => window.dispatchEvent(new Event('gatekeep:account'))}
    >
      {photo && photo !== failed ? (
        <img
          src={photo}
          width={36}
          height={36}
          className="h-full w-full rounded-full object-cover"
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
  const { user, status } = useIdentity();
  const [open, setOpen] = useState(false),
    [view, setView] = useState<'profile' | 'settings' | 'merge' | 'delete' | 'nexus'>('profile');
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState('');
  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [scope, setScope] = useState<'global' | 'song' | 'playlist'>('global');
  const isOledProtocol = usePlayerStore((s) => s.isOledProtocol);
  const toggleOledProtocol = usePlayerStore((s) => s.toggleOledProtocol);
  const isVaultLibraryEnabled = usePlayerStore((s) => s.isVaultLibraryEnabled);
  const toggleVaultLibrary = usePlayerStore((s) => s.toggleVaultLibrary);
  const setIsMomentsDrawerOpen = usePlayerStore((s) => s.setIsMomentsDrawerOpen);
  const canUseTheMoment = useAccountFeatureAccess('theMoment');
  const canUseNexusDiagnostics = useAccountFeatureAccess('nexusDiagnostics');
  const canUseVaultLibrary = useAccountFeatureAccess('vaultLibrary');
  const dialog = useRef<HTMLDialogElement>(null);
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
          ? 'Sign in again, then confirm within five minutes.'
          : 'Deletion unavailable. Your request can be retried.',
      );
    await accountClient().auth.signOut({ scope: 'local' });
    setOpen(false);
  }
  const leaveWarning = status !== 'Synced' && user;
  const accountToolsSection = (
    <section className={styles.section} aria-labelledby="account-studio-heading">
      <h2 id="account-studio-heading" className={styles.sectionTitle}>DISPLAY &amp; HIGHLIGHTS</h2>
      {canUseVaultLibrary && user && (
        <button
          type="button"
          className={styles.actionRow}
          aria-pressed={isVaultLibraryEnabled}
          onClick={toggleVaultLibrary}
        >
          <span>
            <span>VAULT LIBRARY · Personal Catalog</span>
            <span className={styles.actionMeta}>
              Switch your library &amp; search catalog to your analyzed Drive Vault
            </span>
          </span>
          <span className={styles.actionRight}>{isVaultLibraryEnabled ? 'ON' : 'OFF'}</span>
        </button>
      )}
      {canUseTheMoment && (
        <button
          type="button"
          className={styles.actionRow}
          onClick={() => {
            setOpen(false);
            setIsMomentsDrawerOpen(true);
          }}
        >
          <span>
            <span>THE MOMENT · Predicted Highlights</span>
            <span className={styles.actionMeta}>
              Detect 10–30s chorus, drop &amp; vocal highlights across themes
            </span>
          </span>
          <span className={styles.actionRight}>Open</span>
        </button>
      )}
      {canUseNexusDiagnostics && user && (
        <button
          type="button"
          className={styles.actionRow}
          onClick={() => setView('nexus')}
        >
          <span>
            <span>NEXUS Infrastructure Diagnostics</span>
            <span className={styles.actionMeta}>
              Owner-only provider health, latency &amp; library migration audit
            </span>
          </span>
          <span className={styles.actionRight}>Open</span>
        </button>
      )}
      <button
        type="button"
        className={styles.actionRow}
        aria-pressed={isOledProtocol}
        onClick={toggleOledProtocol}
      >
        <span>
          <span>OLED Protocol</span>
          <span className={styles.actionMeta}>
            Pure black, low brightness, pixel-shift &amp; idle dim (may help reduce OLED exposure; cannot guarantee burn-in prevention)
          </span>
        </span>
        <span className={styles.actionRight}>{isOledProtocol ? 'ON' : 'OFF'}</span>
      </button>
    </section>
  );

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
            <X size={16} />
          </button>
        </div>
        <div className={styles.dialogHeader}>
          <h1 id="profile-title">
            {!user
              ? 'Your library'
              : view === 'settings'
                ? 'Account settings'
                : view === 'merge'
                  ? 'Merge guest library?'
                  : view === 'nexus'
                    ? 'NEXUS Diagnostics'
                    : view === 'delete'
                      ? 'Delete account?'
                      : String(user.user_metadata.full_name || 'Your account')}
          </h1>
          {user && (
            <span className={styles.syncBadge} role="status">
              <span className={`${styles.syncDot} ${status !== 'Synced' ? styles.syncDotMuted : ''}`} aria-hidden="true" />
              <span>{status}</span>
            </span>
          )}
        </div>
        <div className={styles.dialogBody}>
          {user && (
            <>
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
                  {accountToolsSection}
                </>
              )}
              {view === 'settings' && (
                <>
                  <section className={styles.section} aria-labelledby="pref-heading">
                    <h2 id="pref-heading" className={styles.sectionTitle}>PREFERENCES</h2>
                    <label htmlFor="pref-scope" className={styles.fieldLabel}>Default visualizer</label>
                    <div className={styles.selectWrap}>
                      <select
                        id="pref-scope"
                        aria-label="Preference scope"
                        className={styles.select}
                        value={scope}
                        onChange={(e) => setScope(e.target.value as typeof scope)}
                      >
                        <option value="global">Library default</option>
                        <option value="song">Current song</option>
                        <option value="playlist">Playing playlist</option>
                      </select>
                      <ChevronDown size={14} className={styles.selectChevron} aria-hidden="true" />
                    </div>
                    <div className={styles.selectWrap}>
                      <select
                        aria-label="Choose visualizer"
                        className={styles.select}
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
                      <ChevronDown size={14} className={styles.selectChevron} aria-hidden="true" />
                    </div>
                  </section>

                  <section className={styles.section} aria-labelledby="lib-heading">
                    <h2 id="lib-heading" className={styles.sectionTitle}>LIBRARY</h2>
                    <button className={styles.actionRow} onClick={() => setView('merge')}>
                      <span>
                        <span>Merge this browser’s guest library</span>
                        <span className={styles.actionMeta}>Combine local playlists and likes into your account</span>
                      </span>
                    </button>
                    <button className={styles.actionRow} disabled={busy} onClick={() => run(download)}>
                      <span>
                        <span>Export data</span>
                        <span className={styles.actionMeta}>Download a JSON backup of your library</span>
                      </span>
                    </button>
                  </section>

                  <section className={styles.section} aria-labelledby="sync-heading">
                    <h2 id="sync-heading" className={styles.sectionTitle}>SYNCHRONIZATION</h2>
                    <button
                      className={styles.actionRow}
                      disabled={busy}
                      onClick={() => {
                        retrySync();
                        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
                        setMessage('Library synchronized.');
                      }}
                    >
                      <span>Sync now</span>
                      <span className={styles.actionRight}>
                        {lastSyncedAt ? `Last: ${lastSyncedAt}` : status}
                      </span>
                    </button>
                  </section>

                  <section className={styles.section} aria-labelledby="acct-heading">
                    <h2 id="acct-heading" className={styles.sectionTitle}>ACCOUNT</h2>
                    {leaveWarning && (
                      <p>
                        Signing out clears this account’s device copy. Sync or export pending changes first.
                      </p>
                    )}
                    <button
                      className={styles.actionRow}
                      disabled={busy}
                      onClick={() => run(() => signOut(false))}
                    >
                      <span>Sign out</span>
                    </button>
                    {!confirmSignOutAll ? (
                      <button
                        className={styles.actionRow}
                        disabled={busy}
                        onClick={() => setConfirmSignOutAll(true)}
                      >
                        <span>Sign out everywhere</span>
                      </button>
                    ) : (
                      <div className="flex items-center justify-between gap-2 py-2 text-xs text-neutral-300">
                        <span>Revoke all active sessions?</span>
                        <span className="flex items-center gap-2">
                          <button
                            className="px-2.5 py-1 rounded bg-white text-black font-semibold"
                            disabled={busy}
                            onClick={() => {
                              setConfirmSignOutAll(false);
                              void run(() => signOut(true));
                            }}
                          >
                            Confirm
                          </button>
                          <button
                            className="px-2 py-1 text-neutral-400 hover:text-white"
                            onClick={() => setConfirmSignOutAll(false)}
                          >
                            Cancel
                          </button>
                        </span>
                      </div>
                    )}
                    <button className={styles.dangerRow} onClick={() => setView('delete')}>
                      <span>Delete account</span>
                    </button>
                  </section>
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
                    This permanently removes your account and its private library. Sign in again,
                    then type DELETE to confirm.
                  </p>
                  {user.app_metadata.provider === 'email' ? (
                    <p>Sign out and sign in with your password before confirming deletion.</p>
                  ) : (
                    <button className={styles.row} disabled={busy} onClick={() => run(googleLogin)}>
                      Verify with Google
                    </button>
                  )}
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
              {view === 'nexus' && canUseNexusDiagnostics && <OwnerNexusDiagnosticsPanel />}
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
            </>
          )}
          {!user && accountToolsSection}
          {message && <p role="status" className="mt-2 text-xs text-lime-300">{message}</p>}
        </div>
        <div className={styles.dialogFooter}>
          {user && view !== 'profile' ? (
            <button className={styles.backBtn} onClick={() => { setConfirmSignOutAll(false); setView('profile'); }}>
              ← Back to account
            </button>
          ) : (
            <span />
          )}
          <a className={styles.privacy} href="/privacy" target="_blank" rel="noreferrer">
            Privacy
          </a>
        </div>
      </dialog>
    )
  );
}
