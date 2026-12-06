'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Minus,
  Plus,
  RotateCcw,
  UserRound,
  X,
} from 'lucide-react';
import { accountClient, accountsEnabled, googleLogin } from '@/lib/account/client';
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
import {
  DEFAULT_SYNC_OFFSET_MS,
  THEME_MODES,
  usePlayerStore,
  type PreferredPlaybackSource,
} from '@/stores/usePlayerStore';
import { useSpotifyStore } from '@/stores/useSpotifyStore';
import { SpotifyBrandIcon } from '@/components/auth/SpotifyLoginButton';
import { useAccountFeatureAccess } from '@/lib/account/entitlements';
import type { DjMixPresetId, DjTransitionBars } from '@/engine/flow';
import type { OwnerStudioConfig } from '@/lib/account/studioSettings';
import { OwnerNexusDiagnosticsPanel } from './OwnerNexusDiagnosticsPanel';
import styles from './Profile.module.css';

const STUDIO_PRESET_OPTIONS: Array<{ id: DjMixPresetId; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'cut_in_fade_out', label: 'Cut in fade out' },
  { id: 'bass_swap', label: 'Bass swap' },
  { id: 'filter_sweep', label: 'Filter sweep' },
  { id: 'fade', label: 'Fade' },
];

const STUDIO_BARS_OPTIONS: Array<{ id: DjTransitionBars; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 2, label: '2 bars' },
  { id: 4, label: '4 bars' },
  { id: 8, label: '8 bars' },
];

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
      type="button"
      className={`${styles.trigger} ${!photo && !name ? '!w-9 !px-0 sm:!w-auto sm:!px-3' : ''}`}
      aria-label="Your account"
      title={name || 'Profile & settings'}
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
        <>
          <UserRound size={15} />
          <span className="hidden sm:inline">Account</span>
        </>
      )}
    </button>
  );
}

export function LoginGateModal() {
  const { user, status } = useIdentity();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'profile' | 'studio' | 'settings' | 'merge' | 'delete' | 'nexus'>('profile');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [scope, setScope] = useState<'global' | 'song' | 'playlist'>('global');

  // Preferences & Display State
  const visualizerMode = usePlayerStore((s) => s.visualizerMode);
  const setVisualizerMode = usePlayerStore((s) => s.setVisualizerMode);
  const preferredPlaybackSource = usePlayerStore((s) => s.preferredPlaybackSource);
  const setPreferredPlaybackSource = usePlayerStore((s) => s.setPreferredPlaybackSource);
  const isSnowVisible = usePlayerStore((s) => s.isSnowVisible);
  const toggleSnow = usePlayerStore((s) => s.toggleSnow);
  const isOledProtocol = usePlayerStore((s) => s.isOledProtocol);
  const toggleOledProtocol = usePlayerStore((s) => s.toggleOledProtocol);

  // Studio (Owner Only) State
  const syncOffsetMs = usePlayerStore((s) => s.syncOffsetMs);
  const setSyncOffsetMs = usePlayerStore((s) => s.setSyncOffsetMs);
  const isFlowEnabled = usePlayerStore((s) => s.isFlowEnabled);
  const setIsFlowEnabled = usePlayerStore((s) => s.setIsFlowEnabled);
  const flowPreset = usePlayerStore((s) => s.flowPreset);
  const setFlowPreset = usePlayerStore((s) => s.setFlowPreset);
  const flowBars = usePlayerStore((s) => s.flowBars);
  const setFlowBars = usePlayerStore((s) => s.setFlowBars);
  const flowSmartSkip = usePlayerStore((s) => s.flowSmartSkip);
  const setFlowSmartSkip = usePlayerStore((s) => s.setFlowSmartSkip);
  const isVaultLibraryEnabled = usePlayerStore((s) => s.isVaultLibraryEnabled);
  const toggleVaultLibrary = usePlayerStore((s) => s.toggleVaultLibrary);
  const setIsMomentsDrawerOpen = usePlayerStore((s) => s.setIsMomentsDrawerOpen);

  // Spotify Integration State
  const isSpotifyConnected = useSpotifyStore((s) => s.isAuthenticated);
  const spotifyProfileName = useSpotifyStore((s) => s.profileName);
  const spotifyProfileProduct = useSpotifyStore((s) => s.profileProduct);
  const spotifyDevice = useSpotifyStore((s) => s.currentDevice);
  const openSpotifySetup = useSpotifyStore((s) => s.openSetupModal);
  const disconnectSpotify = useSpotifyStore((s) => s.logout);

  // Entitlements (owner-only features strictly behind email allowlist + server checks)
  const canUseDjMix = useAccountFeatureAccess('djFlowConsole');
  const canUseTheMoment = useAccountFeatureAccess('theMoment');
  const canUseNexusDiagnostics = useAccountFeatureAccess('nexusDiagnostics');
  const canUseVaultLibrary = useAccountFeatureAccess('vaultLibrary');
  const hasOwnerStudio = Boolean(user && canUseDjMix);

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
    const el = dialog.current!;
    const trigger = document.activeElement;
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

  // Hydrate server-verified Studio configuration when owner signs in
  useEffect(() => {
    if (!hasOwnerStudio) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data } = await accountClient().auth.getSession();
        const token = data.session?.access_token;
        if (!token || cancelled) return;
        const res = await fetch('/api/account/studio', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as { config?: OwnerStudioConfig };
        const cfg = json?.config;
        if (!cfg || cancelled) return;
        setSyncOffsetMs(cfg.syncOffsetMs);
        setIsFlowEnabled(cfg.flowEnabled);
        setFlowPreset(cfg.flowPreset);
        setFlowBars(cfg.flowBars);
        setFlowSmartSkip(cfg.flowSmartSkip);
      } catch {
        // Non-fatal in offline/dev environments without Supabase configured
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hasOwnerStudio, setFlowBars, setIsFlowEnabled, setFlowPreset, setFlowSmartSkip, setSyncOffsetMs]);

  async function persistStudioPatch(patch: Partial<OwnerStudioConfig>) {
    if (!hasOwnerStudio) return;
    const state = usePlayerStore.getState();
    const nextConfig: OwnerStudioConfig = {
      syncOffsetMs: patch.syncOffsetMs ?? state.syncOffsetMs,
      flowEnabled: patch.flowEnabled ?? state.isFlowEnabled,
      flowPreset: patch.flowPreset ?? state.flowPreset,
      flowBars: patch.flowBars ?? state.flowBars,
      flowSmartSkip: patch.flowSmartSkip ?? state.flowSmartSkip,
    };

    if (patch.syncOffsetMs !== undefined) setSyncOffsetMs(patch.syncOffsetMs);
    if (patch.flowEnabled !== undefined) setIsFlowEnabled(patch.flowEnabled);
    if (patch.flowPreset !== undefined) setFlowPreset(patch.flowPreset);
    if (patch.flowBars !== undefined) setFlowBars(patch.flowBars);
    if (patch.flowSmartSkip !== undefined) setFlowSmartSkip(patch.flowSmartSkip);

    try {
      const { data } = await accountClient().auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      await fetch('/api/account/studio', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(nextConfig),
      });
    } catch {
      // Retain local Studio adjustment if network sync fails
    }
  }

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
    const link = document.createElement('a');
    const url = URL.createObjectURL(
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

  const headerTitle =
    view === 'studio' && hasOwnerStudio
      ? 'Studio'
      : view === 'nexus' && canUseNexusDiagnostics
        ? 'NEXUS Diagnostics'
        : view === 'settings'
          ? 'Account settings'
          : view === 'merge'
            ? 'Merge guest library?'
            : view === 'delete'
              ? 'Delete account?'
              : user
                ? String(user.user_metadata.full_name || 'Your account')
                : 'Profile';

  const spotifyAccountSummary = spotifyProfileName
    ? `Connected as ${spotifyProfileName}${spotifyProfileProduct ? ` (${spotifyProfileProduct})` : ''}`
    : spotifyDevice?.name
      ? `Connected · ${spotifyDevice.name}`
      : 'Connected for optional external playback';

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
          <button type="button" aria-label="Close profile" onClick={() => setOpen(false)}>
            <X size={16} />
          </button>
        </div>

        <div className={styles.dialogHeader}>
          <h1 id="profile-title">{headerTitle}</h1>
          {user && (
            <span className={styles.syncBadge} role="status">
              <span className={`${styles.syncDot} ${status !== 'Synced' ? styles.syncDotMuted : ''}`} aria-hidden="true" />
              <span>{status}</span>
            </span>
          )}
        </div>

        <div className={styles.dialogBody}>
          {view === 'profile' && (
            <>
              {/* 1. ACCOUNT */}
              <section className={styles.section} aria-labelledby="account-sec-heading">
                <h2 id="account-sec-heading" className={styles.sectionTitle}>ACCOUNT</h2>
                {!user ? (
                  <>
                    {accountsEnabled && (
                      <button type="button" className={styles.primary} disabled={busy} onClick={() => run(googleLogin)}>
                        Sign in with Google
                      </button>
                    )}
                    <p className="text-xs text-neutral-400">
                      {accountsEnabled
                        ? 'Sync playlists, visual preferences, and saved playback across devices.'
                        : 'Guest mode active on this device.'}
                    </p>
                  </>
                ) : (
                  <button type="button" className={styles.actionRow} onClick={() => setView('settings')}>
                    <span>
                      <span>{String(user.email || user.user_metadata.full_name || 'Signed in')}</span>
                      <span className={styles.actionMeta}>Session security, data export &amp; account deletion</span>
                    </span>
                    <span className={styles.actionRight}>Manage</span>
                  </button>
                )}
              </section>

              {/* 2. PREFERENCES */}
              <section className={styles.section} aria-labelledby="pref-sec-heading">
                <h2 id="pref-sec-heading" className={styles.sectionTitle}>PREFERENCES</h2>

                <div className="mb-3">
                  <span className={styles.fieldLabel}>Playback source</span>
                  <div className={styles.segmented} role="group" aria-label="Preferred playback source">
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'gatekeep', label: 'GATEKEEP' },
                        { id: 'spotify', label: 'Spotify' },
                      ] as Array<{ id: PreferredPlaybackSource; label: string }>
                    ).map((opt) => {
                      const active = preferredPlaybackSource === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setPreferredPlaybackSource(opt.id);
                            setMessage(
                              opt.id === 'gatekeep'
                                ? 'Playback source locked to GATEKEEP Library.'
                                : opt.id === 'spotify'
                                  ? 'Spotify preferred when connected.'
                                  : 'Playback source set to Auto.'
                            );
                          }}
                          className={`${styles.segmentedBtn} ${active ? styles.segmentedBtnActive : ''}`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {user && (
                  <div className={styles.selectWrap}>
                    <select
                      aria-label="Preference scope"
                      className={styles.select}
                      value={scope}
                      onChange={(e) => setScope(e.target.value as typeof scope)}
                    >
                      <option value="global">Library default visualizer</option>
                      <option value="song">Current song visualizer</option>
                      <option value="playlist">Playing playlist visualizer</option>
                    </select>
                    <ChevronDown size={14} className={styles.selectChevron} aria-hidden="true" />
                  </div>
                )}

                <div className={styles.selectWrap}>
                  <select
                    aria-label="Default visualizer"
                    className={styles.select}
                    value={scope === 'global' && !user ? visualizerMode : ''}
                    onChange={(e) => {
                      const choice = e.target.value;
                      if (!choice) return;
                      if (user) {
                        void run(async () => {
                          await saveTheme(scope, choice === 'inherit' ? '' : choice);
                          if (scope === 'global' && choice !== 'inherit') {
                            setVisualizerMode(choice as typeof visualizerMode);
                          }
                          setMessage('Visualizer preference saved.');
                        });
                      } else {
                        setVisualizerMode(choice as typeof visualizerMode);
                        setMessage(`Visualizer set to ${getThemeMeta(choice as typeof visualizerMode)?.name || choice}.`);
                      }
                    }}
                  >
                    {(!user || scope !== 'global') ? null : (
                      <option value="" disabled>
                        Choose default visualizer
                      </option>
                    )}
                    {user && scope !== 'global' && (
                      <option value="" disabled>
                        Choose visualizer
                      </option>
                    )}
                    {user && scope !== 'global' && <option value="inherit">Inherit default</option>}
                    {THEME_MODES.map((m) => (
                      <option key={m} value={m}>
                        {getThemeMeta(m)?.name || m}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} className={styles.selectChevron} aria-hidden="true" />
                </div>

                <button
                  type="button"
                  className={styles.actionRow}
                  aria-pressed={isSnowVisible}
                  onClick={toggleSnow}
                >
                  <span>
                    <span>Seasonal snow</span>
                    <span className={styles.actionMeta}>Subtle drifting frost across ambient themes</span>
                  </span>
                  <span className={styles.actionRight}>{isSnowVisible ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  type="button"
                  className={styles.actionRow}
                  aria-pressed={isOledProtocol}
                  onClick={toggleOledProtocol}
                >
                  <span>
                    <span>OLED Protocol</span>
                    <span className={styles.actionMeta}>
                      Pure black contrast, low brightness &amp; pixel-shift protection
                    </span>
                  </span>
                  <span className={styles.actionRight}>{isOledProtocol ? 'ON' : 'OFF'}</span>
                </button>
              </section>

              {/* 3. CONNECTIONS */}
              <section className={styles.section} aria-labelledby="connections-sec-heading">
                <h2 id="connections-sec-heading" className={styles.sectionTitle}>CONNECTIONS</h2>
                <div className="py-1.5 px-2 rounded bg-[#141414] border border-white/[0.08] mb-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <SpotifyBrandIcon
                      className="w-4 h-4 shrink-0"
                      fill={isSpotifyConnected ? '#1DB954' : '#737373'}
                    />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-neutral-100 flex items-center gap-1.5">
                        <span>Spotify</span>
                        <span
                          className={`inline-block w-1.5 h-1.5 rounded-full ${
                            isSpotifyConnected ? 'bg-[#1DB954]' : 'bg-neutral-500'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="text-[11px] font-normal text-neutral-400">
                          {isSpotifyConnected ? 'Connected' : 'Not connected'}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400 m-0 truncate">
                        {isSpotifyConnected
                          ? spotifyAccountSummary
                          : 'Optional external playback; native GATEKEEP music always stays ready.'}
                      </p>
                    </div>
                  </div>
                </div>

                {!isSpotifyConnected ? (
                  <button
                    type="button"
                    className={styles.actionRow}
                    onClick={() => {
                      setOpen(false);
                      openSpotifySetup();
                    }}
                  >
                    <span>
                      <span>Connect Spotify</span>
                      <span className={styles.actionMeta}>Link Spotify playback &amp; playlist import</span>
                    </span>
                    <span className={styles.actionRight}>Connect</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className={styles.actionRow}
                      onClick={() => {
                        setOpen(false);
                        openSpotifySetup();
                      }}
                    >
                      <span>
                        <span>Spotify playback &amp; device settings</span>
                        <span className={styles.actionMeta}>Active device status &amp; reconnect guide</span>
                      </span>
                      <span className={styles.actionRight}>Open</span>
                    </button>
                    <button
                      type="button"
                      className={styles.dangerRow}
                      onClick={() => {
                        disconnectSpotify();
                        setMessage('Spotify disconnected. GATEKEEP library remains active.');
                      }}
                    >
                      <span>
                        <span>Disconnect Spotify</span>
                        <span className={styles.actionMeta}>Remove Spotify session without interrupting native music</span>
                      </span>
                      <span className={styles.actionRight}>Disconnect</span>
                    </button>
                  </>
                )}
              </section>

              {/* 4. LIBRARY */}
              <section className={styles.section} aria-labelledby="library-sec-heading">
                <h2 id="library-sec-heading" className={styles.sectionTitle}>LIBRARY</h2>
                <button type="button" className={styles.row} onClick={library}>
                  <span>Your Library</span>
                  <span className={styles.actionRight}>Open</span>
                </button>
                <button type="button" className={styles.row} onClick={library}>
                  <span>Playlists &amp; Import</span>
                  <span className={styles.actionRight}>Browse</span>
                </button>
                {user && (
                  <>
                    <button type="button" className={styles.actionRow} onClick={() => run(resumeLibrarySession)}>
                      <span>Resume saved playback</span>
                      <span className={styles.actionRight}>Resume</span>
                    </button>
                    <button type="button" className={styles.actionRow} onClick={() => setView('merge')}>
                      <span>
                        <span>Merge guest library</span>
                        <span className={styles.actionMeta}>Combine browser playlists and likes into your account</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={styles.actionRow}
                      disabled={busy}
                      onClick={() => {
                        retrySync();
                        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
                        setMessage('Library synchronized.');
                      }}
                    >
                      <span>Sync now</span>
                      <span className={styles.actionRight}>{lastSyncedAt ? `Last: ${lastSyncedAt}` : status}</span>
                    </button>
                  </>
                )}
                <button type="button" className={styles.actionRow} disabled={busy} onClick={() => run(download)}>
                  <span>
                    <span>Export library JSON</span>
                    <span className={styles.actionMeta}>Download a local backup of your playlists</span>
                  </span>
                </button>
              </section>

              {/* 5. SUPPORT */}
              <section className={styles.section} aria-labelledby="support-sec-heading">
                <h2 id="support-sec-heading" className={styles.sectionTitle}>SUPPORT</h2>
                <button
                  type="button"
                  className={styles.actionRow}
                  onClick={() => {
                    setOpen(false);
                    window.dispatchEvent(new Event('gatekeep:open-shortcuts'));
                  }}
                >
                  <span>
                    <span>Keyboard shortcuts</span>
                    <span className={styles.actionMeta}>Quick keys for themes, playback, search &amp; HUD</span>
                  </span>
                  <span className={styles.actionRight}>?</span>
                </button>
                <a className={styles.actionRow} href="/terms" target="_blank" rel="noreferrer">
                  <span>Terms of Service</span>
                  <span className={styles.actionRight}>↗</span>
                </a>
                <a className={styles.actionRow} href="/privacy" target="_blank" rel="noreferrer">
                  <span>Privacy Policy</span>
                  <span className={styles.actionRight}>↗</span>
                </a>
              </section>

              {/* 6. STUDIO (Owner-only: gated cleanly to saumyaparekh937@gmail.com + /api/account/studio) */}
              {hasOwnerStudio && (
                <section className={styles.section} aria-labelledby="owner-studio-heading">
                  <h2 id="owner-studio-heading" className={styles.sectionTitle}>STUDIO · OWNER ONLY</h2>
                  <button type="button" className={styles.actionRow} onClick={() => setView('studio')}>
                    <span>
                      <span>Studio Mixing &amp; Sync Calibration</span>
                      <span className={styles.actionMeta}>
                        Private FLOW engine tuning, lyric sync offset &amp; owner tools
                      </span>
                    </span>
                    <span className={styles.actionRight}>Open</span>
                  </button>
                </section>
              )}
            </>
          )}

          {/* OWNER-ONLY STUDIO VIEW */}
          {view === 'studio' && hasOwnerStudio && (
            <>
              <section className={styles.section} aria-labelledby="studio-sync-heading">
                <h2 id="studio-sync-heading" className={styles.sectionTitle}>LYRIC SYNC CALIBRATION</h2>
                <div className={styles.studioBox}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-neutral-300">Offset</span>
                    <span className="font-mono text-sm font-bold text-white">
                      {syncOffsetMs > 0 ? `+${syncOffsetMs}ms` : `${syncOffsetMs}ms`}
                    </span>
                  </div>
                  <div className={styles.studioStepper}>
                    <button
                      type="button"
                      className={styles.studioStepBtn}
                      onClick={() => void persistStudioPatch({ syncOffsetMs: Math.max(-2000, syncOffsetMs - 50) })}
                      aria-label="Delay lyrics 50ms"
                    >
                      <Minus size={14} />
                    </button>
                    <button
                      type="button"
                      className={styles.studioChip}
                      onClick={() => void persistStudioPatch({ syncOffsetMs: DEFAULT_SYNC_OFFSET_MS })}
                    >
                      <RotateCcw size={11} className="inline mr-1" />
                      Reset ({DEFAULT_SYNC_OFFSET_MS}ms)
                    </button>
                    <button
                      type="button"
                      className={styles.studioStepBtn}
                      onClick={() => void persistStudioPatch({ syncOffsetMs: Math.min(2000, syncOffsetMs + 50) })}
                      aria-label="Advance lyrics 50ms"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <div className={styles.studioPresetRow}>
                    {[-300, -150, 0, 150, 300].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => void persistStudioPatch({ syncOffsetMs: preset })}
                        className={`${styles.studioChip} ${syncOffsetMs === preset ? styles.studioChipActive : ''}`}
                      >
                        {preset > 0 ? `+${preset}` : `${preset}`}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              <section className={styles.section} aria-labelledby="studio-flow-heading">
                <h2 id="studio-flow-heading" className={styles.sectionTitle}>AUTONOMOUS DJ ENGINE</h2>
                <button
                  type="button"
                  className={styles.actionRow}
                  aria-pressed={isFlowEnabled}
                  onClick={() => void persistStudioPatch({ flowEnabled: !isFlowEnabled })}
                >
                  <span>
                    <span>Autonomous FLOW mixing</span>
                    <span className={styles.actionMeta}>Runs automatically for all native listeners</span>
                  </span>
                  <span className={styles.actionRight}>{isFlowEnabled ? 'ON' : 'OFF'}</span>
                </button>

                <div className="mt-2 mb-3">
                  <span className={styles.fieldLabel}>Owner transition curve override</span>
                  <div className={styles.studioPresetRow}>
                    {STUDIO_PRESET_OPTIONS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => void persistStudioPatch({ flowPreset: p.id })}
                        className={`${styles.studioChip} ${flowPreset === p.id ? styles.studioChipActive : ''}`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mb-3">
                  <span className={styles.fieldLabel}>Phrase length</span>
                  <div className={styles.studioPresetRow}>
                    {STUDIO_BARS_OPTIONS.map((b) => (
                      <button
                        key={String(b.id)}
                        type="button"
                        onClick={() => void persistStudioPatch({ flowBars: b.id })}
                        className={`${styles.studioChip} ${flowBars === b.id ? styles.studioChipActive : ''}`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  className={styles.actionRow}
                  aria-pressed={flowSmartSkip}
                  onClick={() => void persistStudioPatch({ flowSmartSkip: !flowSmartSkip })}
                >
                  <span>
                    <span>Smart intro / outro skip</span>
                    <span className={styles.actionMeta}>Trim dead intros &amp; outros around beat drops (10–30s)</span>
                  </span>
                  <span className={styles.actionRight}>{flowSmartSkip ? 'ON' : 'OFF'}</span>
                </button>
              </section>

              <section className={styles.section} aria-labelledby="studio-vault-heading">
                <h2 id="studio-vault-heading" className={styles.sectionTitle}>VAULT &amp; DIAGNOSTICS</h2>
                {canUseVaultLibrary && (
                  <button
                    type="button"
                    className={styles.actionRow}
                    aria-pressed={isVaultLibraryEnabled}
                    onClick={toggleVaultLibrary}
                  >
                    <span>
                      <span>VAULT LIBRARY · Personal Catalog</span>
                      <span className={styles.actionMeta}>
                        Switch catalog to analyzed Drive Vault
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
                        10–30s chorus, drop &amp; vocal highlights
                      </span>
                    </span>
                    <span className={styles.actionRight}>Open</span>
                  </button>
                )}
                {canUseNexusDiagnostics && (
                  <button type="button" className={styles.actionRow} onClick={() => setView('nexus')}>
                    <span>
                      <span>NEXUS Infrastructure Diagnostics</span>
                      <span className={styles.actionMeta}>Provider health, latency &amp; library migration audit</span>
                    </span>
                    <span className={styles.actionRight}>Open</span>
                  </button>
                )}
              </section>
            </>
          )}

          {user && view === 'settings' && (
            <section className={styles.section} aria-labelledby="acct-heading">
              <h2 id="acct-heading" className={styles.sectionTitle}>ACCOUNT SESSION &amp; DATA</h2>
              {leaveWarning && (
                <p>
                  Signing out clears this account’s device copy. Sync or export pending changes first.
                </p>
              )}
              <button
                type="button"
                className={styles.actionRow}
                disabled={busy}
                onClick={() => run(() => signOut(false))}
              >
                <span>Sign out</span>
              </button>
              {!confirmSignOutAll ? (
                <button
                  type="button"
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
                      type="button"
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
                      type="button"
                      className="px-2 py-1 text-neutral-400 hover:text-white"
                      onClick={() => setConfirmSignOutAll(false)}
                    >
                      Cancel
                    </button>
                  </span>
                </div>
              )}
              <button type="button" className={styles.dangerRow} onClick={() => setView('delete')}>
                <span>Delete account</span>
              </button>
            </section>
          )}

          {user && view === 'merge' && (
            <>
              <p>
                Copy this device’s guest playlists, likes and history into your private account.
                Existing account entries take precedence.
              </p>
              <button
                type="button"
                className={styles.primary}
                disabled={busy || status !== 'Synced'}
                onClick={() =>
                  run(async () => {
                    const count = await mergeGuestLibrary();
                    setView('profile');
                    setMessage(count + ' library records added.');
                    retrySync();
                  })
                }
              >
                Confirm merge
              </button>
            </>
          )}

          {user && view === 'delete' && (
            <>
              <p>
                This permanently removes your account and its private library. Sign in again,
                then type DELETE to confirm.
              </p>
              {user.app_metadata.provider === 'email' ? (
                <p>Sign out and sign in with your password before confirming deletion.</p>
              ) : (
                <button type="button" className={styles.row} disabled={busy} onClick={() => run(googleLogin)}>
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
                type="button"
                className={styles.primary}
                disabled={busy || confirm !== 'DELETE'}
                onClick={() => run(remove)}
              >
                Permanently delete account
              </button>
            </>
          )}

          {user && view === 'nexus' && canUseNexusDiagnostics && <OwnerNexusDiagnosticsPanel />}

          {user && status === 'Conflicting edits' && (
            <>
              <p>
                This device and another device changed the library. Export a copy before choosing the
                version to keep.
              </p>
              <button type="button" className={styles.row} onClick={() => run(download)}>
                Export device copy
              </button>
              <button type="button" className={styles.row} onClick={() => resolveSync('cloud')}>
                Use cloud version
              </button>
              <button type="button" className={styles.row} onClick={() => resolveSync('device')}>
                Keep device version
              </button>
            </>
          )}

          {message && (
            <p role="status" className="mt-2 text-xs text-lime-300">
              {message}
            </p>
          )}
        </div>

        <div className={styles.dialogFooter}>
          {view !== 'profile' ? (
            <button
              type="button"
              className={styles.backBtn}
              onClick={() => {
                setConfirmSignOutAll(false);
                setView(view === 'nexus' && hasOwnerStudio ? 'studio' : 'profile');
              }}
            >
              ← Back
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
